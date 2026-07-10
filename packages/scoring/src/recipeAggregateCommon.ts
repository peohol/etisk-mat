import {
  Score,
  type EvidenceItem,
  type Ingredient,
  type Recipe,
  type ScoreFactor,
} from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
// Brukes av miljø-delskåren (felles forbeholdstekst for ikke-vurderte delskårer).
import { NOT_YET_SCORED_CAVEAT } from "./healthV1";
import {
  ENVIRONMENT_INSCOPE_WEIGHT_TOTAL,
  ENVIRONMENT_NOT_YET_SCORED,
  ENVIRONMENT_SUBSCORE_WEIGHTS,
  mapAcidificationPerKg,
  mapClimatePerKg,
  mapEcotoxicityPerKg,
  mapEutrophicationPerKg,
  mapLandUsePerKg,
  mapWaterPerKg,
  mapWaterScarcityPerKg,
} from "./environmentV1";

/**
 * Felles byggesteiner for oppskriftsskårene (delt mellom miljø-aggregeringen og velferds-/etikk-
 * aggregeringen). Miljøskåren (`environment-recipe@1.1.0`) er UENDRET fra `recipeScoresV1` – den er kun
 * flyttet hit slik at både miljø og den nye kalorivektede velferden (`welfare-recipe@2.0.0`, ADR 0175)
 * kan dele masse-/linje-plumbing uten å duplisere store kodeblokker (helse gjenbruker `recipeHealthV2`).
 */

export const SCORE_FLOOR = 1;
export const SCORE_CEIL = 100;

/** Vedtatt valg 4 (forslag 05, ADR 0037): manglende data holder aldri retten tilbake. */
export const MISSING_DATA_CAVEAT =
  "Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence " +
  "reflekterer hvor mye som faktisk er kildebelagt.";

export function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

export function avg(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** En masse-løst oppskriftslinje med sin ingrediens og bevis. */
export interface ResolvedLine {
  ingredient: Ingredient;
  evidence: EvidenceItem[];
  massGrams: number;
}

/** Konservativ (verste) miljøintensitet per kg for én enhet på én ingrediens. */
export function environmentPerKg(
  line: ResolvedLine,
  unit: string,
): { value: number; evidenceIds: string[]; confidences: number[]; agreement: number } | undefined {
  const perKg: { value: number; evidenceId: string; confidence: number }[] = [];
  for (const ev of line.evidence) {
    if (ev.subjectType !== "ingredient" || ev.subjectId !== line.ingredient.id) continue;
    if (ev.dimension !== "environment" || ev.valueUnit !== unit || ev.value === undefined) continue;
    if (ev.valueBasis === "per_kg")
      perKg.push({ value: Math.max(0, ev.value), evidenceId: ev.id, confidence: ev.confidence });
    else if (ev.valueBasis === "per_100g")
      perKg.push({
        value: Math.max(0, ev.value) * 10,
        evidenceId: ev.id,
        confidence: ev.confidence,
      });
  }
  if (perKg.length === 0) return undefined;
  perKg.sort((a, b) => a.value - b.value);
  const best = perKg[0]!.value;
  const worst = perKg[perKg.length - 1]!.value;
  return {
    value: worst, // konservativt
    evidenceIds: perKg.map((p) => p.evidenceId),
    confidences: perKg.map((p) => p.confidence),
    agreement: perKg.length <= 1 || worst === 0 ? 1 : clamp(best / worst, 0, 1),
  };
}

/**
 * Rettens miljøskår per 100 g (`environment-recipe@1.1.0`): massevektet intensitet per kg per indikator
 * (Σ intensitet × masse / Σ dekket masse) gjennom de samme avbildningene som `environment@1.0.0`,
 * konservativt scenario per ingrediens. UENDRET fra `recipeScoresV1` – kun flyttet hit.
 */
export function recipeEnvironment(
  recipe: Recipe,
  lines: ResolvedLine[],
  totalMass: number,
  massCaveats: string[],
  computedAt: string,
): Score | null {
  const INDICATORS = [
    {
      key: "climate" as const,
      label: "Klimagassutslipp",
      unit: "kg_co2e",
      map: mapClimatePerKg,
      reason: "Mangler klimagasstall for retten.",
    },
    {
      key: "landUse" as const,
      label: "Arealbeslag",
      unit: "m2_land",
      map: mapLandUsePerKg,
      reason: "Mangler arealtall for retten.",
    },
    {
      key: "pesticides" as const,
      label: "Pesticid- og økotoksisk belastning",
      unit: "ctue_ecotox",
      map: mapEcotoxicityPerKg,
      reason: "Krever økotoksisitetsbevis (CTUe) for retten.",
    },
  ];

  /** Rettens massevektede biodiversitets-risikoverdi [0,100] (konservativt per linje; null hvis ingen). */
  function dishBiodiversity(): {
    value: number;
    evidenceIds: string[];
    confidences: number[];
    coveredMass: number;
  } | null {
    let weightedSum = 0;
    let coveredMass = 0;
    const evidenceIds: string[] = [];
    const confidences: number[] = [];
    for (const line of lines) {
      const lineHits: { value: number; evidenceId: string; confidence: number }[] = [];
      for (const ev of line.evidence) {
        if (ev.subjectType !== "ingredient" || ev.subjectId !== line.ingredient.id) continue;
        if (ev.dimension !== "environment" || ev.valueUnit !== "biodiversity_risk") continue;
        if (ev.value === undefined || ev.valueBasis !== "absolute") continue;
        lineHits.push({
          value: clamp(ev.value, 0, 100),
          evidenceId: ev.id,
          confidence: ev.confidence,
        });
      }
      if (lineHits.length === 0) continue;
      lineHits.sort((a, b) => a.value - b.value);
      const worst = lineHits[0]!; // laveste = verste risiko
      weightedSum += worst.value * (line.massGrams / 1000);
      coveredMass += line.massGrams;
      evidenceIds.push(...lineHits.map((h) => h.evidenceId));
      confidences.push(...lineHits.map((h) => h.confidence));
    }
    if (coveredMass === 0) return null;
    return { value: weightedSum / (coveredMass / 1000), evidenceIds, confidences, coveredMass };
  }

  /** Rettens massevektede intensitet per kg for én LCA-enhet (null hvis ingen linje har bevis). */
  function dishIntensity(unit: string): {
    intensityPerKg: number;
    evidenceIds: string[];
    confidences: number[];
    agreement: number;
    coveredMass: number;
  } | null {
    let burdenWeightedSum = 0;
    let coveredMass = 0;
    const evidenceIds: string[] = [];
    const confidences: number[] = [];
    const lineAgreements: number[] = [];
    for (const line of lines) {
      const hit = environmentPerKg(line, unit);
      if (!hit) continue;
      burdenWeightedSum += hit.value * (line.massGrams / 1000);
      coveredMass += line.massGrams;
      evidenceIds.push(...hit.evidenceIds);
      confidences.push(...hit.confidences);
      lineAgreements.push(hit.agreement);
    }
    if (coveredMass === 0) return null;
    return {
      intensityPerKg: Number((burdenWeightedSum / (coveredMass / 1000)).toFixed(6)),
      evidenceIds,
      confidences,
      agreement: avg(lineAgreements),
      coveredMass,
    };
  }

  const factors: ScoreFactor[] = [];
  const usedEvidenceIds: string[] = [];
  const allConfidences: number[] = [];
  const agreements: number[] = [];
  const unitMassCoverages: number[] = [];
  const caveats = [MISSING_DATA_CAVEAT, ...massCaveats];

  interface Available {
    key: keyof typeof ENVIRONMENT_SUBSCORE_WEIGHTS;
    label: string;
    value: number;
    note: string;
    evidenceIds: string[];
    confidences: number[];
  }
  const available: Available[] = [];
  const unavailable: {
    key: keyof typeof ENVIRONMENT_SUBSCORE_WEIGHTS;
    label: string;
    reason: string;
  }[] = [];

  for (const ind of INDICATORS) {
    let burdenWeightedSum = 0;
    let coveredMass = 0;
    const evidenceIds: string[] = [];
    const confidences: number[] = [];
    const lineAgreements: number[] = [];
    for (const line of lines) {
      const hit = environmentPerKg(line, ind.unit);
      if (!hit) continue;
      burdenWeightedSum += hit.value * (line.massGrams / 1000);
      coveredMass += line.massGrams;
      evidenceIds.push(...hit.evidenceIds);
      confidences.push(...hit.confidences);
      lineAgreements.push(hit.agreement);
    }
    if (coveredMass === 0) {
      unavailable.push({ key: ind.key, label: ind.label, reason: ind.reason });
      continue;
    }
    // Rettens intensitet per kg, normalisert mot dekket masse (ingen antatt null for udekket).
    const dishIntensityPerKg = burdenWeightedSum / (coveredMass / 1000);
    const mapped = ind.map(Number(dishIntensityPerKg.toFixed(6)));
    available.push({
      key: ind.key,
      label: ind.label,
      value: mapped.value,
      note: mapped.note,
      evidenceIds,
      confidences,
    });
    agreements.push(avg(lineAgreements));
    unitMassCoverages.push(totalMass > 0 ? coveredMass / totalMass : 0);
  }
  // Vann-delskår: foretrekk knapphetsvektet vann (l_water_scarcity); fall ellers tilbake på rått
  // volum (l_water) som svakere proxy.
  let usedRawWaterProxy = false;
  {
    const scarcity = dishIntensity("l_water_scarcity");
    const raw = scarcity ? null : dishIntensity("l_water");
    const chosen = scarcity ?? raw;
    if (!chosen) {
      unavailable.push({ key: "water", label: "Vannbruk", reason: "Mangler vanntall for retten." });
    } else {
      const mapped = scarcity
        ? mapWaterScarcityPerKg(chosen.intensityPerKg)
        : mapWaterPerKg(chosen.intensityPerKg);
      usedRawWaterProxy = !scarcity;
      available.push({
        key: "water",
        label: "Vannbruk",
        value: mapped.value,
        note: mapped.note,
        evidenceIds: chosen.evidenceIds,
        confidences: chosen.confidences,
      });
      agreements.push(chosen.agreement);
      unitMassCoverages.push(totalMass > 0 ? chosen.coveredMass / totalMass : 0);
    }
  }
  // Biodiversitet og avskoging: massevektet DeDuCE-risikoflagg [0,100] (ikke per-kg).
  {
    const bio = dishBiodiversity();
    if (!bio) {
      unavailable.push({
        key: "biodiversity",
        label: "Biodiversitet og avskoging",
        reason: "Krever avskogings-/biodiversitetsbevis – ikke tilgjengelig ennå.",
      });
    } else {
      available.push({
        key: "biodiversity",
        label: "Biodiversitet og avskoging",
        value: clamp(bio.value, SCORE_FLOOR, SCORE_CEIL),
        note: `massevektet avskogings-risikoflagg ${bio.value.toFixed(1)}/100 (DeDuCE-tier; ikke per-kg)`,
        evidenceIds: bio.evidenceIds,
        confidences: bio.confidences,
      });
      agreements.push(1);
      unitMassCoverages.push(totalMass > 0 ? bio.coveredMass / totalMass : 0);
    }
  }
  // Kombinert delskår «eutrofiering og forsuring»: snitt av forsuring (g_so2e) + eutrofiering (g_po4e),
  // hver massevektet over retten. Tilgjengelig hvis minst én av dem finnes.
  {
    const acid = dishIntensity("g_so2e");
    const eutr = dishIntensity("g_po4e");
    if (!acid && !eutr) {
      unavailable.push({
        key: "eutrophication",
        label: "Eutrofiering og forsuring",
        reason: "Krever eutrofierings-/forsuringsbevis – ikke tilgjengelig ennå.",
      });
    } else {
      const mapped = [
        acid ? mapAcidificationPerKg(acid.intensityPerKg) : null,
        eutr ? mapEutrophicationPerKg(eutr.intensityPerKg) : null,
      ].filter((m): m is { value: number; note: string } => m !== null);
      const parts = [acid, eutr].filter((p): p is NonNullable<typeof p> => p !== null);
      available.push({
        key: "eutrophication",
        label: "Eutrofiering og forsuring",
        value: mapped.reduce((s, m) => s + m.value, 0) / mapped.length,
        note: `snitt av ${mapped.map((m) => m.note).join(" og ")}`,
        evidenceIds: parts.flatMap((p) => p.evidenceIds),
        confidences: parts.flatMap((p) => p.confidences),
      });
      agreements.push(avg(parts.map((p) => p.agreement)));
      // Snitt av indikatorenes dekte masse (ikke maks): delvis dekning for én indikator skal senke
      // confidence, ikke skjules av den andre (Codex P2).
      unitMassCoverages.push(totalMass > 0 ? avg(parts.map((p) => p.coveredMass)) / totalMass : 0);
    }
  }

  if (available.length === 0) return null;

  let availableWeight = 0;
  for (const sub of available) availableWeight += ENVIRONMENT_SUBSCORE_WEIGHTS[sub.key];
  let weightedSum = 0;
  for (const sub of available) {
    const weight = ENVIRONMENT_SUBSCORE_WEIGHTS[sub.key];
    const share = weight / availableWeight;
    const contribution = share * sub.value;
    weightedSum += contribution;
    usedEvidenceIds.push(...sub.evidenceIds);
    allConfidences.push(...sub.confidences);
    factors.push({
      label: sub.label,
      contribution,
      value: sub.value,
      weight: weight / ENVIRONMENT_INSCOPE_WEIGHT_TOTAL,
      evidenceIds: sub.evidenceIds,
      note: `Delskår ${sub.value.toFixed(1)}/100 (rettens massevektede intensitet: ${sub.note}); re-normalisert andel ${(share * 100).toFixed(0)} %`,
    });
  }
  for (const sub of unavailable) {
    const weight = ENVIRONMENT_SUBSCORE_WEIGHTS[sub.key];
    caveats.push(`${sub.label}: ${sub.reason}`);
    factors.push({
      label: sub.label,
      contribution: 0,
      weight: weight / ENVIRONMENT_INSCOPE_WEIGHT_TOTAL,
      evidenceIds: [],
      note: `Ikke tilgjengelig: ${sub.reason}`,
    });
  }
  if (usedRawWaterProxy) {
    caveats.push(
      "Vannbruk teller foreløpig bare totalt forbruk; vi mangler tall som tar hensyn til hvor vannknapt området er.",
    );
  }

  const value = clamp(weightedSum, SCORE_FLOOR, SCORE_CEIL);
  // Dekning måles mot de databærende delskårene (ADR 0096), ikke 100.
  const coverage = availableWeight / ENVIRONMENT_INSCOPE_WEIGHT_TOTAL;
  const confidence = clamp(
    coverage * avg(allConfidences) * avg(agreements) * avg(unitMassCoverages),
    0,
    1,
  );
  if (coverage < 1)
    caveats.push("Vi har data for bare deler av dette, så vurderingen er ufullstendig.");
  caveats.push(NOT_YET_SCORED_CAVEAT(ENVIRONMENT_NOT_YET_SCORED));
  const isExampleData = recipe.isExampleData || lines.some((line) => line.ingredient.isExampleData);
  if (isExampleData) caveats.push("Eksempeldata – ikke en reell vurdering.");

  return Score.parse({
    subjectType: "recipe",
    subjectId: recipe.id,
    dimension: "environment",
    basis: "per_100g",
    value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.environmentRecipeV1,
    dataVersion: "environment-recipe-intensity@1.1.0",
    computedAt,
    explanation: {
      summary: `Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (${availableWeight} av ${ENVIRONMENT_INSCOPE_WEIGHT_TOTAL} vektpoeng dekket).`,
      factors,
      evidenceIds: usedEvidenceIds,
      caveats,
    },
    isExampleData,
  });
}

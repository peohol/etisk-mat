import {
  Score,
  type EvidenceItem,
  type Ingredient,
  type Recipe,
  type ScoreFactor,
} from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { resolveRecipeMassLines } from "./mass";
import { buildEffectiveRecipe } from "./subRecipeFlatten";
import { recipeHealthScoreV2 } from "./recipeHealthV2";
// Brukes fortsatt av miljø-delskåren (felles forbeholdstekst for ikke-vurderte delskårer).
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
import { composeEthics } from "./ethicsV1";
import { welfareScoreV1, isScorableWelfareEvidence } from "./welfareV1";

/**
 * Oppskriftsskårer versjon 1.0.0 (`*-recipe@1.0.0`) – GODKJENT metodikk (forslag 05, ADR 0037).
 *
 * Dimensjonsspesifikk aggregering fra UNDERLIGGENDE data (aldri naivt snitt av ingrediensskårer):
 *  - Helse: rettens næringsprofil per 100 g beregnes nå med den utvidede nutrient-profiling-modellen
 *    `health-recipe@1.2.0` (ADR 0100, `recipeHealthScoreV2`). Den re-baser også etikk-skåren under.
 *  - Miljø: massevektet intensitet per kg (Σ intensitet × masse / Σ masse) per indikator →
 *    samme avbildninger som `environment@1.0.0`. Konservativt scenario per ingrediens.
 *  - Dyrevelferd: massevektet `welfare@1.0.0` over de ANIMALSKE ingrediensene (intensiv størrelse);
 *    `not_applicable` uten animalske ingredienser. Kritiske flagg samles (→ etikk-veto).
 *  - Etikk: vedtatt geometri/caps (`composeEthics`) over rettens helse/miljø/velferd.
 *
 * Vedtatte valg (repo-eier): publisert grunnlag er PER 100 G (porsjonsstørrelse er forfatterdefinert
 * og urettferdig som sammenligning); beregningen tar utgangspunkt i RÅ råvarer med et standard
 * tilberedningsforbehold; oppskrifter holdes ALDRI tilbake pga. manglende skåringsdata – manglende
 * data signaliseres (lav/ingen confidence, caveats), men retten vises.
 */

const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/**
 * Konfidens-faktor for etikk når dyrevelferd er RELEVANT, men ikke vurdert (mangler data, ADR 0135).
 * Etikk regnes da fra helse+miljø (uten velferd), men en relevant dimensjon mangler – så sikkerheten
 * senkes med denne faktoren for å signalisere hullet (i stedet for den gamle, kunstig lave skåren).
 */
const UNASSESSED_WELFARE_ETHICS_CONFIDENCE = 0.5;

/** Vedtatt valg 4 (forslag 05): manglende data holder aldri retten tilbake. */
const MISSING_DATA_CAVEAT =
  "Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence " +
  "reflekterer hvor mye som faktisk er kildebelagt.";

export interface RecipeScoresV1Input {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /**
   * Valgfritt oppslag for underoppskrifter (ADR 0120). Når oppgitt, flates `subRecipeId`-linjer ut til
   * underoppskriftens egne, masse-skalerte ingredienslinjer FØR skårene aggregeres – så foreldrerettens
   * helse/miljø/dyrevelferd/etikk bygger på de faktiske råvarene (prinsipp 8), aldri på underoppskriftens
   * ferdige skår. Uten oppslaget (eller uten subRecipeId-linjer) er oppførselen identisk som før.
   */
  recipesById?: ReadonlyMap<string, Recipe>;
}

export interface RecipeScoresV1Options {
  /** Overstyr beregningstidspunktet (determinisme i tester). Default er faktisk tidspunkt. */
  computedAt?: string;
}

export type RecipeWelfareV1Result =
  | {
      applicable: true;
      assessed: true;
      score: Score;
      criticalFlags: string[];
      /** Samme flagg gruppert per ingrediens-id – bærer id-en gjennom til gate-kontrakten. */
      criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[];
    }
  | {
      // Animalske ingredienser finnes, men INGEN har skårbar velferdsdata → «Ikke vurdert» (ADR 0135).
      // Skal ALDRI bli en gulv-verdi (1/100) som drar etikken kunstig ned via velferds-cap.
      applicable: true;
      assessed: false;
      reason: string;
      /** De animalske ingrediensene som mangler velferdsdata (mater missing_welfare-review). */
      unassessedIngredientIds: string[];
    }
  | { applicable: false; assessed: false; reason: string };

export interface RecipeScoresV1Result {
  /** Rettens helseskår per 100 g, eller null når ingen helsebevis ble brukt. */
  health: Score | null;
  /** Rettens miljøskår per 100 g, eller null når ingen miljøbevis ble brukt. */
  environment: Score | null;
  /** Rettens dyrevelferd (massevektet over animalske ingredienser), eller not_applicable. */
  welfare: RecipeWelfareV1Result;
  /** Rettens etikkskår (krever helse + miljø; null ellers, med årsak i `ethicsUnavailableReason`). */
  ethics: Score | null;
  ethicsUnavailableReason?: string;
  /** Etiske veto-markører (fra ingredienser med kritiske velferdsfunn) – mater publiserings-gaten. */
  ethicsVetoes: { ingredientId: string; vetoReasons: string[] }[];
  /** Andel linjer som fikk masse (masse for uløste linjer er ukjent). */
  massCoverage: number;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function avg(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

interface ResolvedLine {
  ingredient: Ingredient;
  evidence: EvidenceItem[];
  massGrams: number;
}

/** Konservativ (verste) miljøintensitet per kg for én enhet på én ingrediens. */
function environmentPerKg(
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
 * Beregner oppskriftsskårene (`*-recipe@1.0.0`). Kaster aldri – manglende data gir null-skårer,
 * lav confidence og forklarende caveats; retten holdes aldri tilbake.
 */
export function recipeScoresV1(
  input: RecipeScoresV1Input,
  options: RecipeScoresV1Options = {},
): RecipeScoresV1Result {
  const { ingredientsById, evidenceByIngredientId } = input;
  const computedAt = options.computedAt ?? new Date().toISOString();

  // Underoppskrift-utflating (ADR 0120): flat ut subRecipeId-linjer FØR skårene aggregeres, så miljø/
  // dyrevelferd/etikk bygger på de faktiske råvarene (prinsipp 8). Helse-skåren flater ut selv via
  // recipesById-gjennomstrømmingen under.
  const flattened = input.recipesById
    ? buildEffectiveRecipe(input.recipe, { recipesById: input.recipesById, ingredientsById })
    : null;
  const recipe = flattened?.effectiveRecipe ?? input.recipe;
  const subRecipeCaveats = flattened?.caveats ?? [];

  const massLines = resolveRecipeMassLines(recipe, ingredientsById);
  const lines: ResolvedLine[] = [];
  for (const resolved of massLines.resolvedMassLines) {
    const ingredient = ingredientsById.get(resolved.ingredientId);
    if (!ingredient) continue;
    lines.push({
      ingredient,
      evidence: evidenceByIngredientId.get(ingredient.id) ?? [],
      massGrams: resolved.grams,
    });
  }
  const totalMass = lines.reduce((sum, line) => sum + line.massGrams, 0);
  const massCoverage = massLines.totalLines === 0 ? 0 : lines.length / massLines.totalLines;
  const massCaveats: string[] = [...subRecipeCaveats];
  if (massCoverage < 1) {
    massCaveats.push(
      `Ufullstendig masse: ${lines.length} av ${massLines.totalLines} linjer fikk masse; uløste linjer inngår ikke.`,
    );
  }

  // Helse: rettens helseskår beregnes nå med den utvidede nutrient-profiling-modellen
  // `health-recipe@1.2.0` (ADR 0100), fra de samme massevektede underliggende næringsdataene. Den
  // re-baser også etikk-skåren under (etikk komponerer rettens helse/miljø/velferd).
  // Helse-skåren flater ut selv (samme underoppskrift-pre-pass) via recipesById-gjennomstrømmingen, så
  // den får sin egen subRecipe-caveat og bygger på de samme faktiske råvarene.
  const health = recipeHealthScoreV2(
    {
      recipe: input.recipe,
      ingredientsById,
      evidenceByIngredientId,
      recipesById: input.recipesById,
    },
    { computedAt },
  );
  const environment =
    totalMass > 0 ? recipeEnvironment(recipe, lines, totalMass, massCaveats, computedAt) : null;
  const welfare = recipeWelfare(recipe, lines, massCoverage, massCaveats, computedAt);

  // Velferdens kritiske flagg per ingrediens (for publiserings-gaten, som forventer ingrediens-id).
  const vetoes: { ingredientId: string; vetoReasons: string[] }[] = welfare.assessed
    ? welfare.criticalFlagsByIngredient.map((entry) => ({
        ingredientId: entry.ingredientId,
        vetoReasons: entry.flags,
      }))
    : [];

  let ethics: Score | null = null;
  let ethicsUnavailableReason: string | undefined;
  if (health && environment) {
    ethics = recipeEthics(recipe, health, environment, welfare, massCaveats, computedAt);
  } else {
    ethicsUnavailableReason =
      "Etikk krever rettens helse- og miljøskår; en eller begge mangler datagrunnlag.";
  }

  return {
    health,
    environment,
    welfare,
    ethics,
    ethicsUnavailableReason,
    ethicsVetoes: vetoes,
    massCoverage,
  };
}

function recipeEnvironment(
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

function recipeWelfare(
  recipe: Recipe,
  lines: ResolvedLine[],
  massCoverage: number,
  massCaveats: string[],
  computedAt: string,
): RecipeWelfareV1Result {
  const animalLines = lines.filter((line) =>
    ["kjøtt", "fisk_skalldyr", "egg", "meieri"].includes(line.ingredient.category),
  );
  if (animalLines.length === 0) {
    return {
      applicable: false,
      assessed: false,
      reason:
        "Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.",
    };
  }

  // Skill animalske linjer MED skårbar velferdsdata fra dem som mangler den (ADR 0135). Fisk skåres
  // ALLTID: den strenge føre-var-modellen i welfare@1.0.0 gir en BEVISST lav verdi når data mangler
  // (oppdrettsfisk skal ikke få moderate skårer uten data) – det er en vurdering, ikke et datahull.
  // Øvrige animalske kategorier (kjøtt/egg/meieri) må ha faktisk skårbar velferdsdata for å telle;
  // ellers er de «Ikke vurdert», ikke 1/100 (som tidligere dro etikken kunstig ned via velferds-cap).
  const isAssessable = (line: ResolvedLine): boolean =>
    line.ingredient.category === "fisk_skalldyr" ||
    line.evidence.some((ev) => isScorableWelfareEvidence(ev, line.ingredient.id));
  const assessedLines = animalLines.filter(isAssessable);
  const unassessedLines = animalLines.filter((line) => !isAssessable(line));

  if (assessedLines.length === 0) {
    const names = unassessedLines.map((line) => line.ingredient.canonicalName).join(", ");
    return {
      applicable: true,
      assessed: false,
      reason: `Retten har dyrevelferds-relevante ingredienser (${names}), men ingen har kildebelagt velferdsdata ennå – dyrevelferd er ikke vurdert (ikke en dårlig skår).`,
      unassessedIngredientIds: unassessedLines.map((line) => line.ingredient.id),
    };
  }

  const factors: ScoreFactor[] = [];
  const usedEvidenceIds: string[] = [];
  const criticalFlags: string[] = [];
  const caveats = [
    "Massevektet welfare@1.0.0 over rettens animalske ingredienser med velferdsdata (intensiv størrelse).",
    MISSING_DATA_CAVEAT,
    ...massCaveats,
  ];

  // Skåren massevektes over de VURDERTE animalske linjene; de uvurderte holdes utenfor (og senker
  // confidence via assessedShare nedenfor), i stedet for å trekke verdien til gulvet.
  const assessedMass = assessedLines.reduce((sum, line) => sum + line.massGrams, 0);
  const totalAnimalMass = animalLines.reduce((sum, line) => sum + line.massGrams, 0);
  const assessedShare = totalAnimalMass > 0 ? assessedMass / totalAnimalMass : 1;
  const criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[] = [];
  let weightedValue = 0;
  let weightedConfidence = 0;
  for (const line of assessedLines) {
    const result = welfareScoreV1(
      { ingredient: line.ingredient, evidence: line.evidence },
      { computedAt },
    );
    if (!result.applicable) continue; // kan ikke skje (kategori-filteret), men typesikkert
    const share = assessedMass > 0 ? line.massGrams / assessedMass : 0;
    weightedValue += share * result.score.value;
    weightedConfidence += share * result.score.confidence;
    usedEvidenceIds.push(...result.score.explanation.evidenceIds);
    if (result.criticalFlags.length > 0) {
      const flags = result.criticalFlags.map((flag) => `${line.ingredient.canonicalName}: ${flag}`);
      criticalFlags.push(...flags);
      criticalFlagsByIngredient.push({ ingredientId: line.ingredient.id, flags });
    }
    factors.push({
      label: line.ingredient.canonicalName,
      contribution: share * result.score.value,
      value: result.score.value,
      weight: Number(share.toFixed(4)),
      evidenceIds: result.score.explanation.evidenceIds,
      note: `welfare@1.0.0 ${result.score.value.toFixed(1)}/100 × masseandel ${(share * 100).toFixed(0)} % (confidence ${result.score.confidence.toFixed(2)})`,
    });
  }
  if (unassessedLines.length > 0) {
    const names = unassessedLines.map((line) => line.ingredient.canonicalName).join(", ");
    caveats.push(
      `Dyrevelferd ikke vurdert for ${names} (mangler kildebelagt velferdsdata); de er holdt utenfor skåren, og sikkerheten er senket tilsvarende.`,
    );
  }
  if (criticalFlags.length > 0) {
    caveats.push(`Kritiske velferdsflagg: ${criticalFlags.length} funn (se etikk-veto).`);
  }

  const welfareIsExample =
    recipe.isExampleData || assessedLines.some((line) => line.ingredient.isExampleData);
  if (welfareIsExample) caveats.push("Eksempeldata – ikke en reell vurdering.");
  const score = Score.parse({
    subjectType: "recipe",
    subjectId: recipe.id,
    dimension: "welfare",
    basis: "unspecified",
    value: clamp(weightedValue, SCORE_FLOOR, SCORE_CEIL),
    confidence: clamp(
      weightedConfidence * (massCoverage > 0 ? massCoverage : 0) * assessedShare,
      0,
      1,
    ),
    formulaVersion: FORMULA_VERSIONS.welfareRecipeV1,
    dataVersion: "welfare-recipe-massweighted@1.1.0",
    computedAt,
    explanation: {
      summary: `Rettens dyrevelferd (welfare-recipe@1.1.0): massevektet over ${assessedLines.length} av ${animalLines.length} animalske ingredienser med velferdsdata.`,
      factors,
      evidenceIds: usedEvidenceIds,
      caveats,
    },
    isExampleData: welfareIsExample,
  });
  return { applicable: true, assessed: true, score, criticalFlags, criticalFlagsByIngredient };
}

function recipeEthics(
  recipe: Recipe,
  health: Score,
  environment: Score,
  welfare: RecipeWelfareV1Result,
  massCaveats: string[],
  computedAt: string,
): Score {
  // Dyrevelferd inngår i etikken KUN når den faktisk er vurdert (ADR 0135). Er den relevant men ikke
  // vurdert (mangler data), regnes etikk fra helse+miljø (planteformelen) – den gamle gulv-verdien
  // (1/100) brukes ALDRI, så velferds-cap utløses ikke kunstig. Sikkerheten senkes i stedet (under).
  const withWelfare = welfare.assessed;
  const welfareUnassessed = welfare.applicable && !welfare.assessed;
  const composed = composeEthics({
    healthValue: health.value,
    environmentValue: environment.value,
    welfareValue: withWelfare ? welfare.score.value : null,
    healthConfidence: health.confidence,
    environmentConfidence: environment.confidence,
    welfareConfidence: withWelfare ? welfare.score.confidence : null,
  });
  const confidence = welfareUnassessed
    ? clamp(composed.confidence * UNASSESSED_WELFARE_ETHICS_CONFIDENCE, 0, 1)
    : composed.confidence;
  const caveats = [
    `Sammenstilling av rettens delskårer med vedtatt formel: ${composed.formulaText}.`,
    MISSING_DATA_CAVEAT,
    ...massCaveats,
  ];
  if (welfare.applicable === false) {
    caveats.push(`Dyrevelferd ikke aktuelt: ${welfare.reason}`);
  } else if (welfareUnassessed) {
    caveats.push(
      `Dyrevelferd ikke vurdert (mangler data): ${welfare.reason} Etikk er beregnet uten dyrevelferd og er derfor mer usikker.`,
    );
  }
  for (const cap of composed.caps) caveats.push(`Cap utløst: ${cap}`);
  if (welfare.assessed && welfare.criticalFlags.length > 0) {
    caveats.push(
      `ETISK VETO: ${welfare.criticalFlags.length} kritisk(e) velferdsfunn – se publiserings-gaten.`,
    );
  }

  const factors: ScoreFactor[] = [
    {
      label: "Helse (rett)",
      contribution: health.value,
      value: health.value,
      weight: withWelfare ? 0.3 : 0.5,
      evidenceIds: [],
      note: `${health.value.toFixed(1)}/100 (${health.formulaVersion})`,
    },
    {
      label: "Miljø (rett)",
      contribution: environment.value,
      value: environment.value,
      weight: withWelfare ? 0.35 : 0.5,
      evidenceIds: [],
      note: `${environment.value.toFixed(1)}/100 (${environment.formulaVersion})`,
    },
  ];
  if (withWelfare) {
    factors.push({
      label: "Dyrevelferd (rett)",
      contribution: welfare.score.value,
      value: welfare.score.value,
      weight: 0.35,
      evidenceIds: [],
      note: `${welfare.score.value.toFixed(1)}/100 (${welfare.score.formulaVersion})`,
    });
  }

  const ethicsIsExample =
    recipe.isExampleData ||
    health.isExampleData ||
    environment.isExampleData ||
    (welfare.assessed && welfare.score.isExampleData);
  if (ethicsIsExample) caveats.push("Eksempeldata – ikke en reell vurdering.");
  return Score.parse({
    subjectType: "recipe",
    subjectId: recipe.id,
    dimension: "ethics",
    basis: "unspecified",
    value: composed.value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.ethicsRecipeV1,
    dataVersion: "ethics-recipe-composition@1.1.0",
    computedAt,
    explanation: {
      summary: `Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer${composed.caps.length > 0 ? ", med cap" : ""}${welfareUnassessed ? " (dyrevelferd ikke vurdert)" : ""}.`,
      factors,
      evidenceIds: [],
      caveats,
    },
    isExampleData: ethicsIsExample,
  });
}

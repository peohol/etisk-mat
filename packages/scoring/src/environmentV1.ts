import { Score, type ScoreExplanation, type ScoreFactor } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { NOT_YET_SCORED_CAVEAT } from "./healthV1";
import type { IngredientScoringInput } from "./types";

/**
 * Miljøskår for én ingrediens, versjon `environment@1.1.0`.
 *
 * RE-SKOPET (ADR 0096): formelen består nå av de SEKS delskårene vi faktisk har egnet kilde til.
 * Den godkjente målmetodikken (docs/scoring/environment-1.0.0.md, ADR 0033) hadde sju delskårer, men
 * den siste (norsk logistikk/sesong/kjølekjede) manglet kilde for ALLE oppskrifter likt. Å la den
 * telle i nevneren ga et kunstig usikkerhetsinntrykk som ikke skilte oppskrifter fra hverandre. Den
 * er derfor tatt ut av den aktive formelen og dokumentert som et kjent, uniformt forbehold i stedet.
 *
 *   Delskår                                  Vekt   Datagrunnlag i dag
 *   ---------------------------------------  -----  ----------------------------------------
 *   Klimagassutslipp (inkl. arealbruksendr.)  25    kg_co2e per kg
 *   Landbruk / arealbeslag                    15    m2_land per kg
 *   Biodiversitet / habitat / avskoging       20    biodiversity_risk (DeDuCE-risikoflagg)
 *   Vannbruk (knapphetsvektet)                10    l_water_scarcity, ev. proxy l_water
 *   Eutrofiering og forsuring                 10    g_so2e / g_po4e per kg
 *   Pesticid-/økotoksisk belastning           10    ctue_ecotox per kg (AGRIBALYSE)
 *
 * SCENARIOER: Flere bevis for samme indikator tolkes som scenarioer (f.eks. norsk drivhus vs.
 * importert friland). Publisert verdi bruker det KONSERVATIVE (verste) scenarioet; spennet vises i
 * forklaringen, og sprik mellom scenarioer senker confidence (samsvar-leddet i rubrikken).
 * Delskår-verdiene/vektene og scenariohåndteringen er UENDRET fra 1.0.0, så skårverdien (og dermed
 * sammenligning mellom oppskrifter) er bevart. Den samlede verdien re-normaliseres over delskårene
 * som faktisk har datagrunnlag, og confidence = dekning × bevis-confidence × samsvar, der dekning nå
 * måles mot de databærende delskårene (90), ikke 100. Ingen miljøpåstand uten kildebelagt
 * `EvidenceItem`.
 */

const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/** Nominelle vekter for de databærende delskårene. Vedtatt av repo-eier (uendret fra 1.0.0). */
export const ENVIRONMENT_SUBSCORE_WEIGHTS = {
  climate: 25,
  landUse: 15,
  biodiversity: 20,
  water: 10,
  eutrophication: 10,
  pesticides: 10,
} as const;

/**
 * Sum av de databærende delskårenes vekt – nevneren for dekning/confidence (ADR 0096). Erstatter
 * den tidligere harde 100-nevneren som inkluderte logistikk-delskåren uten kilde for noen oppskrift.
 */
export const ENVIRONMENT_INSCOPE_WEIGHT_TOTAL = Object.values(ENVIRONMENT_SUBSCORE_WEIGHTS).reduce(
  (sum, w) => sum + w,
  0,
);

/**
 * Delskårer i den GODKJENTE målmetodikken (ADR 0033) som ennå mangler egnet kilde for ALLE
 * oppskrifter. Holdes utenfor den aktive formelen (ADR 0096), men vises som ett samlet forbehold.
 */
export const ENVIRONMENT_NOT_YET_SCORED = ["norsk logistikk, sesong og kjølekjede"] as const;

/** Beskriver inndata-kontrakten formelen brukte (for reproduserbarhet via `dataVersion`). */
const ENVIRONMENT_V1_DATA_VERSION = "environment-subscores@1.0.0";

/** LCA-enheter med datagrunnlag i dag. Verdier normaliseres til per kg. */
const SUPPORTED_UNITS = [
  "kg_co2e",
  "m2_land",
  "l_water",
  "l_water_scarcity",
  "g_so2e",
  "g_po4e",
  "ctue_ecotox",
] as const;
type EnvironmentEvidenceUnit = (typeof SUPPORTED_UNITS)[number];

/** Ett scenario (én observasjon) for en indikator, normalisert til per kg. */
interface ScenarioHit {
  valuePerKg: number;
  evidenceId: string;
  confidence: number;
}

/** Alle scenarioer for en indikator, sortert stigende (best → verst). */
interface IndicatorScenarios {
  hits: ScenarioHit[];
  /** Konservativt (høyeste, dvs. verste) per-kg-tall – grunnlag for publisert delskår. */
  conservative: ScenarioHit;
  /** min/max-forhold som samsvarsmål i [0, 1]; 1 = scenarioene er enige. */
  agreement: number;
}

type SubscoreResult =
  | {
      available: true;
      value: number;
      evidenceIds: string[];
      confidences: number[];
      agreement: number;
      note: string;
    }
  | { available: false; reason: string };

export interface EnvironmentScoreV1Options {
  /** Overstyr beregningstidspunktet (determinisme i tester). Default er faktisk tidspunkt. */
  computedAt?: string;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/**
 * Leser LCA-bevis: subjekt = denne ingrediensen, dimensjon `environment`, basis `per_kg`/`per_100g`,
 * støttet enhet. ALLE treff per enhet beholdes som scenarioer (ulikt health, der første treff vinner).
 */
function selectScenarios(
  input: IngredientScoringInput,
): Map<EnvironmentEvidenceUnit, IndicatorScenarios> {
  const supported = new Set<string>(SUPPORTED_UNITS);
  const byUnit = new Map<EnvironmentEvidenceUnit, ScenarioHit[]>();
  for (const evidence of input.evidence) {
    if (evidence.subjectType !== "ingredient") continue;
    if (evidence.subjectId !== input.ingredient.id) continue;
    if (evidence.dimension !== "environment") continue;
    if (evidence.value === undefined || evidence.valueUnit === undefined) continue;
    if (!supported.has(evidence.valueUnit)) continue;
    let valuePerKg: number;
    if (evidence.valueBasis === "per_kg") valuePerKg = Math.max(0, evidence.value);
    else if (evidence.valueBasis === "per_100g") valuePerKg = Math.max(0, evidence.value) * 10;
    else continue;
    const unit = evidence.valueUnit as EnvironmentEvidenceUnit;
    const list = byUnit.get(unit) ?? [];
    list.push({ valuePerKg, evidenceId: evidence.id, confidence: evidence.confidence });
    byUnit.set(unit, list);
  }
  const result = new Map<EnvironmentEvidenceUnit, IndicatorScenarios>();
  for (const [unit, hits] of byUnit) {
    hits.sort((a, b) => a.valuePerKg - b.valuePerKg);
    const best = hits[0]!.valuePerKg;
    const worst = hits[hits.length - 1]!.valuePerKg;
    const agreement = hits.length <= 1 || worst === 0 ? 1 : clamp(best / worst, 0, 1);
    result.set(unit, { hits, conservative: hits[hits.length - 1]!, agreement });
  }
  return result;
}

/**
 * Foreløpig avbildning per indikator: logaritmisk intensitet → [0, 100], høyere = bedre.
 * Log-skala fordi LCA-intensiteter spenner flere størrelsesordener (grønnsaker ~0,5 vs.
 * storfe ~60 kg CO2e/kg); lineær skala ville visket ut forskjellene mellom plantevarer.
 */
function logIntensityScore(valuePerKg: number, scale: number, pointsPerDoubling: number): number {
  return clamp(100 - pointsPerDoubling * Math.log2(1 + valuePerKg / scale), 0, 100);
}

/** Rene avbildninger per indikator (delt med oppskriftsnivået). Verdi inn er intensitet per kg. */
export function mapClimatePerKg(kgCo2ePerKg: number): { value: number; note: string } {
  return {
    value: logIntensityScore(kgCo2ePerKg, 1, 20),
    note: `${kgCo2ePerKg} kg CO2e/kg → 100 − 20·log2(1 + v)`,
  };
}
export function mapLandUsePerKg(m2PerKg: number): { value: number; note: string } {
  return {
    value: logIntensityScore(m2PerKg, 1, 16),
    note: `${m2PerKg} m²/kg → 100 − 16·log2(1 + v)`,
  };
}
export function mapWaterPerKg(litersPerKg: number): { value: number; note: string } {
  return {
    value: logIntensityScore(litersPerKg, 100, 18),
    note: `${litersPerKg} l/kg → 100 − 18·log2(1 + v/100); UVEKTET volum (knapphetsvekting mangler)`,
  };
}
/** Knapphetsvektet vannbruk (L-ekv per kg) → [0,100]. Foreløpig avbildning (ADR 0040), kalibrerbar. */
export function mapWaterScarcityPerKg(litersEqPerKg: number): { value: number; note: string } {
  return {
    value: logIntensityScore(litersEqPerKg, 1000, 16),
    note: `${litersEqPerKg} L-ekv/kg (knapphetsvektet) → 100 − 16·log2(1 + v/1000)`,
  };
}

/**
 * Vann-delskåren. Foretrekker knapphetsvektet vann (`l_water_scarcity`) når det finnes; faller ellers
 * tilbake på rått volum (`l_water`) som en svakere proxy (flagges i forklaringen).
 */
function waterSubscore(
  scenarios: Map<EnvironmentEvidenceUnit, IndicatorScenarios>,
): SubscoreResult {
  if (scenarios.has("l_water_scarcity")) {
    return scenarioSubscore(
      scenarios,
      "l_water_scarcity",
      "Mangler vanntall per kg.",
      (v) => mapWaterScarcityPerKg(v).value,
      (v) => mapWaterScarcityPerKg(v).note,
    );
  }
  return scenarioSubscore(
    scenarios,
    "l_water",
    "Mangler vanntall per kg (l_water).",
    (v) => mapWaterPerKg(v).value,
    (v) => mapWaterPerKg(v).note,
  );
}
/** Forsuring (g SO2-ekv per kg) → [0,100]. Foreløpig avbildning (ADR 0039), kalibrerbar. */
export function mapAcidificationPerKg(gSo2ePerKg: number): { value: number; note: string } {
  return {
    value: logIntensityScore(gSo2ePerKg, 10, 15),
    note: `${gSo2ePerKg} g SO2e/kg → 100 − 15·log2(1 + v/10)`,
  };
}
/** Eutrofiering (g PO4-ekv per kg) → [0,100]. Foreløpig avbildning (ADR 0039), kalibrerbar. */
export function mapEutrophicationPerKg(gPo4ePerKg: number): { value: number; note: string } {
  return {
    value: logIntensityScore(gPo4ePerKg, 10, 15),
    note: `${gPo4ePerKg} g PO4e/kg → 100 − 15·log2(1 + v/10)`,
  };
}
/** Ferskvanns-økotoksisitet (CTUe per kg, EF 3.1) → [0,100]. Foreløpig avbildning (ADR 0042). */
export function mapEcotoxicityPerKg(ctuePerKg: number): { value: number; note: string } {
  return {
    value: logIntensityScore(ctuePerKg, 10, 16),
    note: `${ctuePerKg} CTUe/kg → 100 − 16·log2(1 + v/10)`,
  };
}

/** Avbildningene per enhet, for analyse av formelen (docs/scoring/miljorevisjon/). */
export const environmentMappings = {
  kg_co2e: mapClimatePerKg,
  m2_land: mapLandUsePerKg,
  l_water_scarcity: mapWaterScarcityPerKg,
  g_so2e: mapAcidificationPerKg,
  g_po4e: mapEutrophicationPerKg,
  ctue_ecotox: mapEcotoxicityPerKg,
} as const;

/**
 * Kombinert delskår «eutrofiering og forsuring»: snitt av forsuring (g_so2e) og eutrofiering (g_po4e),
 * der minst én av dem finnes. Konservativt (verste) scenario per indikator, som de øvrige.
 */
function acidEutrophSubscore(
  scenarios: Map<EnvironmentEvidenceUnit, IndicatorScenarios>,
): SubscoreResult {
  const acid = scenarios.get("g_so2e");
  const eutr = scenarios.get("g_po4e");
  if (!acid && !eutr) {
    return {
      available: false,
      reason: "Krever eutrofierings-/forsuringsbevis – ikke tilgjengelig ennå.",
    };
  }
  const parts: { mapped: { value: number; note: string }; ind: IndicatorScenarios }[] = [];
  if (acid) parts.push({ mapped: mapAcidificationPerKg(acid.conservative.valuePerKg), ind: acid });
  if (eutr) parts.push({ mapped: mapEutrophicationPerKg(eutr.conservative.valuePerKg), ind: eutr });
  const value = parts.reduce((s, p) => s + p.mapped.value, 0) / parts.length;
  const evidenceIds = parts.flatMap((p) => p.ind.hits.map((h) => h.evidenceId));
  const confidences = parts.flatMap((p) => p.ind.hits.map((h) => h.confidence));
  const agreement = parts.reduce((s, p) => s + p.ind.agreement, 0) / parts.length;
  return {
    available: true,
    value,
    evidenceIds,
    confidences,
    agreement,
    note: `Snitt av ${parts.map((p) => p.mapped.note).join(" og ")}`,
  };
}

function scenarioSubscore(
  scenarios: Map<EnvironmentEvidenceUnit, IndicatorScenarios>,
  unit: EnvironmentEvidenceUnit,
  unavailableReason: string,
  toScore: (valuePerKg: number) => number,
  describe: (valuePerKg: number) => string,
): SubscoreResult {
  const indicator = scenarios.get(unit);
  if (!indicator) return { available: false, reason: unavailableReason };
  const value = toScore(indicator.conservative.valuePerKg);
  const parts = [describe(indicator.conservative.valuePerKg)];
  if (indicator.hits.length > 1) {
    const best = indicator.hits[0]!.valuePerKg;
    const worst = indicator.conservative.valuePerKg;
    parts.push(
      `${indicator.hits.length} scenarioer (spenn ${best}–${worst} per kg); konservativt (verste) brukt`,
    );
  }
  return {
    available: true,
    value,
    evidenceIds: indicator.hits.map((h) => h.evidenceId),
    confidences: indicator.hits.map((h) => h.confidence),
    agreement: indicator.agreement,
    note: parts.join("; "),
  };
}

/**
 * Leser «biodiversitet og avskoging» som et direkte risikoflagg: `biodiversity_risk`-bevis i [0,100]
 * (basis `absolute`, høyere = lavere risiko). IKKE per-kg – derfor egen lesesti utenom `selectScenarios`.
 * Konservativt: laveste verdi (verste risiko) blant flere bevis brukes.
 */
function biodiversityRiskSubscore(input: IngredientScoringInput): SubscoreResult {
  const hits: { value: number; evidenceId: string; confidence: number }[] = [];
  for (const evidence of input.evidence) {
    if (evidence.subjectType !== "ingredient" || evidence.subjectId !== input.ingredient.id)
      continue;
    if (evidence.dimension !== "environment" || evidence.valueUnit !== "biodiversity_risk")
      continue;
    if (evidence.value === undefined || evidence.valueBasis !== "absolute") continue;
    hits.push({
      value: clamp(evidence.value, 0, 100),
      evidenceId: evidence.id,
      confidence: evidence.confidence,
    });
  }
  if (hits.length === 0) {
    return {
      available: false,
      reason: "Krever avskogings-/biodiversitetsbevis – ikke tilgjengelig ennå.",
    };
  }
  hits.sort((a, b) => a.value - b.value);
  const worst = hits[0]!; // lavest verdi = verste risiko = konservativt
  const best = hits[hits.length - 1]!.value;
  const agreement = hits.length <= 1 || best === 0 ? 1 : clamp(worst.value / best, 0, 1);
  return {
    available: true,
    value: worst.value,
    evidenceIds: hits.map((h) => h.evidenceId),
    confidences: hits.map((h) => h.confidence),
    agreement,
    note: `Avskogings-risikoflagg ${worst.value}/100 (DeDuCE-tier; ikke per-kg)`,
  };
}

/**
 * Beregner `environment@1.0.0` for én ingrediens. Kaster ikke på manglende data – da blir dekning
 * og confidence lav, og delskårene som mangler grunnlag merkes tydelig i forklaringen.
 */
export function environmentScoreV1(
  input: IngredientScoringInput,
  options: EnvironmentScoreV1Options = {},
): Score {
  const { ingredient } = input;
  const scenarios = selectScenarios(input);

  const subscores: {
    key: keyof typeof ENVIRONMENT_SUBSCORE_WEIGHTS;
    label: string;
    result: SubscoreResult;
  }[] = [
    {
      key: "climate",
      label: "Klimagassutslipp",
      result: scenarioSubscore(
        scenarios,
        "kg_co2e",
        "Mangler klimagasstall per kg (kg_co2e).",
        (v) => mapClimatePerKg(v).value,
        (v) => mapClimatePerKg(v).note,
      ),
    },
    {
      key: "landUse",
      label: "Arealbeslag",
      result: scenarioSubscore(
        scenarios,
        "m2_land",
        "Mangler arealtall per kg (m2_land).",
        (v) => mapLandUsePerKg(v).value,
        (v) => mapLandUsePerKg(v).note,
      ),
    },
    {
      key: "biodiversity",
      label: "Biodiversitet og avskoging",
      result: biodiversityRiskSubscore(input),
    },
    {
      key: "water",
      label: "Vannbruk",
      result: waterSubscore(scenarios),
    },
    {
      key: "eutrophication",
      label: "Eutrofiering og forsuring",
      result: acidEutrophSubscore(scenarios),
    },
    {
      key: "pesticides",
      label: "Pesticid- og økotoksisk belastning",
      result: scenarioSubscore(
        scenarios,
        "ctue_ecotox",
        "Krever økotoksisitetsbevis (CTUe) – ikke tilgjengelig ennå.",
        (v) => mapEcotoxicityPerKg(v).value,
        (v) => mapEcotoxicityPerKg(v).note,
      ),
    },
  ];

  const factors: ScoreFactor[] = [];
  const usedEvidenceIds: string[] = [];
  const allConfidences: number[] = [];
  const agreements: number[] = [];
  const caveats: string[] = [];

  let availableWeight = 0;
  let weightedSum = 0;
  for (const { key, result } of subscores) {
    if (result.available) availableWeight += ENVIRONMENT_SUBSCORE_WEIGHTS[key];
  }

  let hasScenarioSpread = false;
  for (const { key, label, result } of subscores) {
    const weight = ENVIRONMENT_SUBSCORE_WEIGHTS[key];
    if (!result.available) {
      caveats.push(`${label}: ${result.reason}`);
      factors.push({
        label,
        contribution: 0,
        weight: weight / ENVIRONMENT_INSCOPE_WEIGHT_TOTAL,
        evidenceIds: [],
        note: `Ikke tilgjengelig: ${result.reason}`,
      });
      continue;
    }
    const share = availableWeight > 0 ? weight / availableWeight : 0;
    const contribution = share * result.value;
    weightedSum += contribution;
    usedEvidenceIds.push(...result.evidenceIds);
    allConfidences.push(...result.confidences);
    agreements.push(result.agreement);
    if (result.agreement < 1) hasScenarioSpread = true;
    factors.push({
      label,
      contribution,
      weight: weight / ENVIRONMENT_INSCOPE_WEIGHT_TOTAL,
      evidenceIds: result.evidenceIds,
      note: `Delskår ${result.value.toFixed(1)}/100 (${result.note}); re-normalisert andel ${(share * 100).toFixed(0)} %`,
    });
  }

  const value = availableWeight > 0 ? clamp(weightedSum, SCORE_FLOOR, SCORE_CEIL) : SCORE_FLOOR;

  // Confidence etter rubrikken: dekning × kildekvalitet (bevis-confidence) × samsvar (scenarioenighet).
  // Dekning måles mot de databærende delskårene (ADR 0096), ikke 100, så strukturelle hull som
  // gjelder alle oppskrifter ikke blåser opp usikkerheten.
  const coverage = availableWeight / ENVIRONMENT_INSCOPE_WEIGHT_TOTAL;
  const avgEvidenceConfidence =
    allConfidences.length === 0
      ? 0
      : allConfidences.reduce((sum, c) => sum + c, 0) / allConfidences.length;
  const avgAgreement =
    agreements.length === 0 ? 0 : agreements.reduce((sum, a) => sum + a, 0) / agreements.length;
  const confidence = clamp(coverage * avgEvidenceConfidence * avgAgreement, 0, 1);

  if (availableWeight === 0) {
    caveats.push("Ingen miljødata funnet – dette er ikke en reell vurdering, bare en plassholder.");
  } else if (coverage < 1) {
    caveats.push("Vi har data for bare deler av dette, så vurderingen er ufullstendig.");
  }
  caveats.push(NOT_YET_SCORED_CAVEAT(ENVIRONMENT_NOT_YET_SCORED));
  if (hasScenarioSpread) {
    caveats.push(
      "Vi er usikre på ingrediensens opprinnelse, så vi har brukt det mest konservativt (forsiktige) anslaget. Det senker sikkerheten.",
    );
  }
  if (scenarios.has("l_water") && !scenarios.has("l_water_scarcity")) {
    caveats.push(
      "Vannbruk teller foreløpig bare totalt forbruk; vi mangler tall som tar hensyn til hvor vannknapt området er.",
    );
  }
  if (ingredient.isExampleData) {
    caveats.push("Eksempeldata – ikke en reell vurdering.");
  }

  const explanation: ScoreExplanation = {
    summary: `Miljøskår (environment@1.1.0) fra ${availableWeight} av ${ENVIRONMENT_INSCOPE_WEIGHT_TOTAL} vektpoeng med datagrunnlag.`,
    factors,
    evidenceIds: usedEvidenceIds,
    caveats,
  };

  return Score.parse({
    subjectType: "ingredient",
    subjectId: ingredient.id,
    dimension: "environment",
    basis: "per_100g",
    value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.environmentV1,
    dataVersion: ENVIRONMENT_V1_DATA_VERSION,
    computedAt: options.computedAt ?? new Date().toISOString(),
    explanation,
    isExampleData: ingredient.isExampleData,
  });
}

import { Score, type ScoreExplanation } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import type { IngredientScoringInput } from "./types";

/**
 * Helseskår for én ingrediens, versjon `health@0.2.0`.
 *
 * VIKTIG: Dette er en FORELØPIG, HEURISTISK formel – ikke en validert, endelig helseskår.
 * Den leser strukturerte `EvidenceItem`-tall (per 100 g) og kombinerer noen få næringsvariabler
 * til en transparent, forklarbar verdi. Ingen helsepåstand uten kildebelagt `EvidenceItem`.
 *
 * Variabler i 0.2.0 (bevisst få):
 *  - Positivt: fiber (`g_fiber`), protein (`g_protein`) – per 100 g.
 *  - Negativt: salt (`g_salt`), sukker (`g_sugar`), mettet fett (`g_saturated_fat`) – per 100 g.
 *  - Vitaminer/mineraler og energitetthet er bevisst utelatt.
 *
 * Skala: start på 50, legg til for fiber/protein innen tak, trekk fra for salt/sukker/mettet fett
 * innen tak, og clamp til [1, 100]. Vektene/takene er illustrative heuristikker, ikke validerte.
 */

const BASELINE = 50;
const FIBER_POINTS_PER_G = 4;
const FIBER_CAP = 30;
const PROTEIN_POINTS_PER_G = 3;
const PROTEIN_CAP = 30;
const SALT_PENALTY_PER_G = 15;
const SALT_CAP = 60;
const SUGAR_PENALTY_PER_G = 2;
const SUGAR_CAP = 30;
const SATURATED_FAT_PENALTY_PER_G = 3;
const SATURATED_FAT_CAP = 30;
const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/** Beskriver inndata-kontrakten formelen brukte (for reproduserbarhet via `dataVersion`). */
const HEALTH_DATA_VERSION = "health-nutrients@0.2.0";

/** Næringsenheter `health@0.2.0` forstår (per 100 g). */
const SUPPORTED_UNITS = ["g_fiber", "g_protein", "g_salt", "g_sugar", "g_saturated_fat"] as const;
type HealthNutrientUnit = (typeof SUPPORTED_UNITS)[number];
const EXPECTED_VARIABLE_COUNT = SUPPORTED_UNITS.length;

interface NutrientHit {
  value: number;
  evidenceId: string;
  confidence: number;
}

export interface HealthScoreOptions {
  /**
   * Overstyr beregningstidspunktet. Default er FAKTISK tidspunkt (`new Date().toISOString()`),
   * slik at `computedAt` reflekterer når skåren ble beregnet (viktig for ferskhet/provenance).
   * Tester/eksempler kan sende et fast tidsstempel for determinisme.
   */
  computedAt?: string;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/**
 * Velger relevante næringsbevis: subjekt = denne ingrediensen, dimensjon `health`,
 * grunnlag `per_100g`, med en tallverdi i en støttet enhet. Første treff per enhet vinner.
 */
function selectNutrients(input: IngredientScoringInput): Map<HealthNutrientUnit, NutrientHit> {
  const supported = new Set<string>(SUPPORTED_UNITS);
  const byUnit = new Map<HealthNutrientUnit, NutrientHit>();
  for (const evidence of input.evidence) {
    if (evidence.subjectType !== "ingredient") continue;
    if (evidence.subjectId !== input.ingredient.id) continue;
    if (evidence.dimension !== "health") continue;
    if (evidence.valueBasis !== "per_100g") continue;
    if (evidence.value === undefined || evidence.valueUnit === undefined) continue;
    if (!supported.has(evidence.valueUnit)) continue;
    const unit = evidence.valueUnit as HealthNutrientUnit;
    if (byUnit.has(unit)) continue;
    byUnit.set(unit, {
      value: Math.max(0, evidence.value),
      evidenceId: evidence.id,
      confidence: evidence.confidence,
    });
  }
  return byUnit;
}

/**
 * Beregner `health@0.1.0` for én ingrediens fra dens `EvidenceItem`-tall.
 * Returnerer en validert `Score` (kaster ikke på manglende data – da blir dekning/confidence lav).
 */
export function healthScore(input: IngredientScoringInput, options: HealthScoreOptions = {}): Score {
  const { ingredient } = input;
  const nutrients = selectNutrients(input);

  const factors: ScoreExplanation["factors"] = [];
  const usedEvidenceIds: string[] = [];
  const caveats: string[] = [
    "Foreløpig heuristisk formel (health@0.1.0) – ikke en validert, endelig helseskår.",
  ];

  let value = BASELINE;

  const fiber = nutrients.get("g_fiber");
  if (fiber) {
    const contribution = Math.min(fiber.value * FIBER_POINTS_PER_G, FIBER_CAP);
    value += contribution;
    factors.push({
      label: "Fiber (per 100 g)",
      contribution,
      evidenceIds: [fiber.evidenceId],
      note: `${fiber.value} g × ${FIBER_POINTS_PER_G}/g, tak +${FIBER_CAP}`,
    });
    usedEvidenceIds.push(fiber.evidenceId);
  } else {
    caveats.push("Mangler fiber per 100 g (g_fiber).");
  }

  const protein = nutrients.get("g_protein");
  if (protein) {
    const contribution = Math.min(protein.value * PROTEIN_POINTS_PER_G, PROTEIN_CAP);
    value += contribution;
    factors.push({
      label: "Protein (per 100 g)",
      contribution,
      evidenceIds: [protein.evidenceId],
      note: `${protein.value} g × ${PROTEIN_POINTS_PER_G}/g, tak +${PROTEIN_CAP}`,
    });
    usedEvidenceIds.push(protein.evidenceId);
  } else {
    caveats.push("Mangler protein per 100 g (g_protein).");
  }

  const salt = nutrients.get("g_salt");
  if (salt) {
    const penalty = Math.min(salt.value * SALT_PENALTY_PER_G, SALT_CAP);
    value -= penalty;
    factors.push({
      label: "Salt (per 100 g)",
      contribution: -penalty,
      evidenceIds: [salt.evidenceId],
      note: `${salt.value} g × ${SALT_PENALTY_PER_G}/g, tak −${SALT_CAP}`,
    });
    usedEvidenceIds.push(salt.evidenceId);
  } else {
    caveats.push("Mangler salt per 100 g (g_salt).");
  }

  const sugar = nutrients.get("g_sugar");
  if (sugar) {
    const penalty = Math.min(sugar.value * SUGAR_PENALTY_PER_G, SUGAR_CAP);
    value -= penalty;
    factors.push({
      label: "Sukker (per 100 g)",
      contribution: -penalty,
      evidenceIds: [sugar.evidenceId],
      note: `${sugar.value} g × ${SUGAR_PENALTY_PER_G}/g, tak −${SUGAR_CAP}`,
    });
    usedEvidenceIds.push(sugar.evidenceId);
  } else {
    caveats.push("Mangler sukker per 100 g (g_sugar).");
  }

  const saturatedFat = nutrients.get("g_saturated_fat");
  if (saturatedFat) {
    const penalty = Math.min(saturatedFat.value * SATURATED_FAT_PENALTY_PER_G, SATURATED_FAT_CAP);
    value -= penalty;
    factors.push({
      label: "Mettet fett (per 100 g)",
      contribution: -penalty,
      evidenceIds: [saturatedFat.evidenceId],
      note: `${saturatedFat.value} g × ${SATURATED_FAT_PENALTY_PER_G}/g, tak −${SATURATED_FAT_CAP}`,
    });
    usedEvidenceIds.push(saturatedFat.evidenceId);
  } else {
    caveats.push("Mangler mettet fett per 100 g (g_saturated_fat).");
  }

  value = clamp(value, SCORE_FLOOR, SCORE_CEIL);

  // Confidence: dekning (hvor mange forventede variabler funnet) × snitt av bevisenes confidence.
  const usedCount = nutrients.size;
  const coverage = usedCount / EXPECTED_VARIABLE_COUNT;
  const avgEvidenceConfidence =
    usedCount === 0
      ? 0
      : [...nutrients.values()].reduce((sum, n) => sum + n.confidence, 0) / usedCount;
  const confidence = clamp(coverage * avgEvidenceConfidence, 0, 1);

  if (usedCount < EXPECTED_VARIABLE_COUNT) {
    caveats.push(
      `Lav dekning: ${usedCount} av ${EXPECTED_VARIABLE_COUNT} forventede næringsvariabler funnet.`,
    );
  }
  if (ingredient.isExampleData) {
    caveats.push("Eksempeldata – ikke en reell vurdering.");
  }

  const explanation: ScoreExplanation = {
    summary: `Heuristisk helseskår fra ${usedCount} av ${EXPECTED_VARIABLE_COUNT} næringsvariabler (per 100 g).`,
    factors,
    evidenceIds: usedEvidenceIds,
    caveats,
  };

  return Score.parse({
    subjectType: "ingredient",
    subjectId: ingredient.id,
    dimension: "health",
    basis: "per_100g",
    value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.health,
    dataVersion: HEALTH_DATA_VERSION,
    // Faktisk beregningstidspunkt som default; deterministisk verdi kun via eksplisitt option.
    computedAt: options.computedAt ?? new Date().toISOString(),
    explanation,
    isExampleData: ingredient.isExampleData,
  });
}

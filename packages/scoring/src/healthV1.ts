import { Score, type ScoreExplanation, type ScoreFactor } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import type { IngredientScoringInput } from "./types";

/**
 * Helseskår for én ingrediens, versjon `health@1.0.0`.
 *
 * Implementerer den GODKJENTE målmetodikken (se docs/scoring/health-1.0.0.md og ADR 0032): fem
 * vektede delskårer som settes sammen til én verdi i [1, 100]. Strukturen og vektene er vedtatt av
 * repo-eier; den interne avbildningen fra næringsstoffer til delskår-verdi er foreløpig og dokumentert.
 *
 *   Delskår                         Vekt   Status i denne versjonen
 *   ------------------------------  -----  -------------------------------------------------------
 *   Næringstetthet                   30    Beregnes fra fiber/protein per 100 g
 *   Uheldig belastning               25    Beregnes fra salt/sukker/mettet fett per 100 g
 *   Matrise og prosessering          15    Krever prosesseringsbevis – ikke tilgjengelig ennå
 *   Biotilgjengelighet/interaksjoner 10    Krever biotilgjengelighetsbevis – ikke tilgjengelig ennå
 *   Utfallsdata for matgruppen       20    Krever matgruppe-utfallsbevis – ikke tilgjengelig ennå
 *
 * Delskårer uten datagrunnlag merkes «ikke tilgjengelig»; de tre siste lyser opp når egne bevistyper
 * innføres. Den samlede verdien RE-NORMALISERES over delskårene som faktisk er tilgjengelige, og
 * confidence reflekterer hvor stor andel av den nominelle vekten som er dekket. Ingen helsepåstand uten
 * kildebelagt `EvidenceItem`.
 */

const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/** Nominelle vekter for de fem delskårene (summerer til 100). Vedtatt av repo-eier. */
export const HEALTH_SUBSCORE_WEIGHTS = {
  nutrientDensity: 30,
  burden: 25,
  matrixProcessing: 15,
  bioavailability: 10,
  outcome: 20,
} as const;

/** Beskriver inndata-kontrakten formelen brukte (for reproduserbarhet via `dataVersion`). */
const HEALTH_V1_DATA_VERSION = "health-subscores@1.0.0";

/** Positive næringsenheter (per 100 g) som driver næringstetthet. */
const POSITIVE_UNITS = ["g_fiber", "g_protein"] as const;
/** Negative næringsenheter (per 100 g) som driver uheldig belastning. */
const NEGATIVE_UNITS = ["g_salt", "g_sugar", "g_saturated_fat"] as const;
type HealthNutrientUnit = (typeof POSITIVE_UNITS)[number] | (typeof NEGATIVE_UNITS)[number];

interface NutrientHit {
  value: number;
  evidenceId: string;
  confidence: number;
}

/** Resultat av en delskår-beregning. */
type SubscoreResult =
  | { available: true; value: number; evidenceIds: string[]; confidences: number[]; note: string }
  | { available: false; reason: string };

export interface HealthScoreV1Options {
  /** Overstyr beregningstidspunktet (determinisme i tester). Default er faktisk tidspunkt. */
  computedAt?: string;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Leser næringsbevis: subjekt = denne ingrediensen, dimensjon `health`, per 100 g, støttet enhet. */
function selectNutrients(input: IngredientScoringInput): Map<HealthNutrientUnit, NutrientHit> {
  const supported = new Set<string>([...POSITIVE_UNITS, ...NEGATIVE_UNITS]);
  const byUnit = new Map<HealthNutrientUnit, NutrientHit>();
  for (const evidence of input.evidence) {
    if (evidence.subjectType !== "ingredient") continue;
    if (evidence.subjectId !== input.ingredient.id) continue;
    if (evidence.dimension !== "health") continue;
    if (evidence.valueBasis !== "per_100g") continue;
    if (evidence.value === undefined || evidence.valueUnit === undefined) continue;
    if (!supported.has(evidence.valueUnit)) continue;
    const unit = evidence.valueUnit as HealthNutrientUnit;
    if (byUnit.has(unit)) continue; // første treff per enhet vinner
    byUnit.set(unit, {
      value: Math.max(0, evidence.value),
      evidenceId: evidence.id,
      confidence: evidence.confidence,
    });
  }
  return byUnit;
}

/** Ren avbildning: næringstetthet [0, 100] fra fiber/protein per 100 g. Delt med oppskriftsnivået. */
export function mapNutrientDensityPer100g(
  fiberG: number | undefined,
  proteinG: number | undefined,
): { value: number; note: string } | null {
  if (fiberG === undefined && proteinG === undefined) return null;
  let value = 40;
  const parts: string[] = ["base 40"];
  if (fiberG !== undefined) {
    const add = Math.min(Math.max(0, fiberG) * 5, 35);
    value += add;
    parts.push(`fiber ${fiberG} g → +${add.toFixed(1)} (tak 35)`);
  }
  if (proteinG !== undefined) {
    const add = Math.min(Math.max(0, proteinG) * 2.5, 25);
    value += add;
    parts.push(`protein ${proteinG} g → +${add.toFixed(1)} (tak 25)`);
  }
  return { value: clamp(value, 0, 100), note: parts.join("; ") };
}

/**
 * Næringstetthet [0, 100] fra fiber/protein per 100 g.
 * Foreløpig avbildning: base 40, + opptil 35 for fiber, + opptil 25 for protein.
 */
function nutrientDensitySubscore(nutrients: Map<HealthNutrientUnit, NutrientHit>): SubscoreResult {
  const fiber = nutrients.get("g_fiber");
  const protein = nutrients.get("g_protein");
  const mapped = mapNutrientDensityPer100g(fiber?.value, protein?.value);
  if (!mapped) {
    return { available: false, reason: "Mangler fiber/protein per 100 g (g_fiber/g_protein)." };
  }
  const hits = [fiber, protein].filter((h): h is NutrientHit => h !== undefined);
  return {
    available: true,
    value: mapped.value,
    evidenceIds: hits.map((h) => h.evidenceId),
    confidences: hits.map((h) => h.confidence),
    note: mapped.note,
  };
}

/**
 * Uheldig belastning [0, 100], der HØYERE = lavere belastning (bedre).
 * Foreløpig avbildning: base 100, − for salt/sukker/mettet fett per 100 g.
 *
 * Krever ALLE tre negative næringsstoffene. Et fravær er ikke det samme som «null belastning»:
 * å starte fra 100 og bare trekke fra for de som finnes, ville gitt en ugunstig ingrediens en
 * uberettiget høy skår fordi manglende salt/sukker/mettet fett ble antatt = 0 uten kilde. Det bryter
 * med «ingen påstand uten EvidenceItem». Mangler ett tall, er delskåren ikke tilgjengelig.
 */
function burdenSubscore(nutrients: Map<HealthNutrientUnit, NutrientHit>): SubscoreResult {
  const salt = nutrients.get("g_salt");
  const sugar = nutrients.get("g_sugar");
  const satfat = nutrients.get("g_saturated_fat");
  if (!salt || !sugar || !satfat) {
    const missing = NEGATIVE_UNITS.filter((u) => !nutrients.has(u));
    return {
      available: false,
      reason: `Krever alle negative næringsstoffene per 100 g; mangler ${missing.join(", ")}.`,
    };
  }
  const mapped = mapBurdenPer100g(salt.value, sugar.value, satfat.value);
  return {
    available: true,
    value: mapped.value,
    evidenceIds: [salt.evidenceId, sugar.evidenceId, satfat.evidenceId],
    confidences: [salt.confidence, sugar.confidence, satfat.confidence],
    note: mapped.note,
  };
}

/**
 * Ren avbildning: uheldig belastning [0, 100] (høyere = lavere belastning) fra salt/sukker/mettet
 * fett per 100 g. Krever alle tre (kalleren håndhever); delt med oppskriftsnivået.
 */
export function mapBurdenPer100g(
  saltG: number,
  sugarG: number,
  satfatG: number,
): { value: number; note: string } {
  const saltSub = Math.min(Math.max(0, saltG) * 20, 50);
  const sugarSub = Math.min(Math.max(0, sugarG) * 2, 30);
  const satfatSub = Math.min(Math.max(0, satfatG) * 3, 30);
  const value = clamp(100 - saltSub - sugarSub - satfatSub, 0, 100);
  const note = [
    "base 100",
    `salt ${saltG} g → −${saltSub.toFixed(1)} (tak 50)`,
    `sukker ${sugarG} g → −${sugarSub.toFixed(1)} (tak 30)`,
    `mettet fett ${satfatG} g → −${satfatSub.toFixed(1)} (tak 30)`,
  ].join("; ");
  return { value, note };
}

/**
 * Beregner `health@1.0.0` for én ingrediens. Kaster ikke på manglende data – da blir dekning og
 * confidence lav, og delskårene som mangler grunnlag merkes tydelig i forklaringen.
 */
export function healthScoreV1(
  input: IngredientScoringInput,
  options: HealthScoreV1Options = {},
): Score {
  const { ingredient } = input;
  const nutrients = selectNutrients(input);

  // Beregn de delskårene vi kan; de tre øvrige krever egne bevistyper som ikke finnes ennå.
  const subscores: { key: keyof typeof HEALTH_SUBSCORE_WEIGHTS; label: string; result: SubscoreResult }[] = [
    { key: "nutrientDensity", label: "Næringstetthet", result: nutrientDensitySubscore(nutrients) },
    { key: "burden", label: "Uheldig belastning", result: burdenSubscore(nutrients) },
    {
      key: "matrixProcessing",
      label: "Matrise og prosessering",
      result: { available: false, reason: "Krever prosesseringsbevis – ikke tilgjengelig ennå." },
    },
    {
      key: "bioavailability",
      label: "Biotilgjengelighet og interaksjoner",
      result: { available: false, reason: "Krever biotilgjengelighetsbevis – ikke tilgjengelig ennå." },
    },
    {
      key: "outcome",
      label: "Utfallsdata for matgruppen",
      result: { available: false, reason: "Krever matgruppe-utfallsbevis – ikke tilgjengelig ennå." },
    },
  ];

  const factors: ScoreFactor[] = [];
  const usedEvidenceIds: string[] = [];
  const allConfidences: number[] = [];
  const caveats: string[] = [
    "Vektene/strukturen er godkjent (health@1.0.0); intern avbildning per delskår er foreløpig.",
  ];

  // Re-normaliser over tilgjengelige delskårer.
  let availableWeight = 0;
  let weightedSum = 0;
  for (const { key, result } of subscores) {
    if (result.available) availableWeight += HEALTH_SUBSCORE_WEIGHTS[key];
  }

  for (const { key, label, result } of subscores) {
    const weight = HEALTH_SUBSCORE_WEIGHTS[key];
    if (!result.available) {
      caveats.push(`${label} (vekt ${weight}): ${result.reason}`);
      factors.push({
        label,
        contribution: 0,
        weight: weight / 100,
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
    factors.push({
      label,
      contribution,
      weight: weight / 100,
      evidenceIds: result.evidenceIds,
      note: `Delskår ${result.value.toFixed(1)}/100 (${result.note}); re-normalisert andel ${(share * 100).toFixed(0)} %`,
    });
  }

  const value = availableWeight > 0 ? clamp(weightedSum, SCORE_FLOOR, SCORE_CEIL) : SCORE_FLOOR;

  // Confidence: dekning (andel av nominell vekt som er dekket) × snitt av brukte bevis-confidence.
  const coverage = availableWeight / 100;
  const avgEvidenceConfidence =
    allConfidences.length === 0
      ? 0
      : allConfidences.reduce((sum, c) => sum + c, 0) / allConfidences.length;
  const confidence = clamp(coverage * avgEvidenceConfidence, 0, 1);

  if (availableWeight === 0) {
    caveats.push("Ingen helsedata funnet – verdien er en nedre grense, ikke en vurdering.");
  } else if (coverage < 1) {
    caveats.push(`Lav dekning: ${availableWeight} av 100 vektpoeng har datagrunnlag.`);
  }
  if (ingredient.isExampleData) {
    caveats.push("Eksempeldata – ikke en reell vurdering.");
  }

  const explanation: ScoreExplanation = {
    summary: `Helseskår (health@1.0.0) fra ${availableWeight} av 100 vektpoeng med datagrunnlag.`,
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
    formulaVersion: FORMULA_VERSIONS.healthV1,
    dataVersion: HEALTH_V1_DATA_VERSION,
    computedAt: options.computedAt ?? new Date().toISOString(),
    explanation,
    isExampleData: ingredient.isExampleData,
  });
}

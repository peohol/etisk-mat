import type { EvidenceValueUnit, Score } from "@etisk-mat/domain";
import { healthScoreV1, type HealthScoreV1Options } from "./healthV1";
import { healthScoreV2, MICRONUTRIENT_UNITS, type HealthScoreV2Options } from "./healthV2";
import type { IngredientScoringInput } from "./types";

/**
 * Velger riktig helseformel for én ingrediens (ADR 0100):
 *  - `health@1.2.0` (nutrient profiling) når ingrediensen har den UTVIDEDE næringsdataen modellen er
 *    bygd for (energi, fett/karbohydrat, tilsatt sukker eller mikronæring) – typisk Matvaretabellen-
 *    importerte varer.
 *  - `health@1.1.0` som FALLBACK når ingrediensen bare har de grunnleggende makroene (fiber/protein +
 *    salt/sukker/mettet fett) – typisk manuelt utfylte varer som ikke finnes i Matvaretabellen.
 *
 * Begge formlene lever side om side bak hver sin `formulaVersion`; valget her er ren datadrevet
 * delegering, ikke en ny formel. Skåren bærer selv hvilken versjon som ble brukt.
 */

/** Enheter som health@1.2.0 utnytter UTOVER health@1.1.0-grunnlaget (trigger for 1.2.0). */
const EXTENDED_HEALTH_UNITS: ReadonlySet<EvidenceValueUnit> = new Set<EvidenceValueUnit>([
  "kcal",
  "g_fat",
  "g_carbohydrate",
  "g_added_sugar",
  ...MICRONUTRIENT_UNITS,
]);

/** Har ingrediensen kildebelagt, utvidet næringsdata (per 100 g, dimensjon health)? */
export function hasExtendedHealthData(input: IngredientScoringInput): boolean {
  return input.evidence.some(
    (e) =>
      e.subjectType === "ingredient" &&
      e.subjectId === input.ingredient.id &&
      e.dimension === "health" &&
      e.valueBasis === "per_100g" &&
      e.valueUnit !== undefined &&
      EXTENDED_HEALTH_UNITS.has(e.valueUnit),
  );
}

export interface IngredientHealthScoreOptions extends HealthScoreV1Options, HealthScoreV2Options {}

/**
 * Beregner ingrediensens helseskår med den rikeste tilgjengelige formelen: `health@1.2.0` når det
 * finnes utvidet næringsdata, ellers `health@1.1.0`. Kaster aldri (begge formlene håndterer
 * manglende data med lav dekning/confidence).
 */
export function ingredientHealthScore(
  input: IngredientScoringInput,
  options: IngredientHealthScoreOptions = {},
): Score {
  return hasExtendedHealthData(input)
    ? healthScoreV2(input, options)
    : healthScoreV1(input, options);
}

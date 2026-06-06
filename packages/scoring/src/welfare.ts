import type { Score } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { makeExampleScore } from "./internal";
import type { IngredientScoringInput } from "./types";

/**
 * TODO(welfare): Reell dyrevelferdsskår skal baseres på kildebelagte
 * indikatorer (produksjonssystem, sertifiseringer, art) og kun gjelde
 * relevante ingredienser. Vegetabilske ingredienser bør håndteres eksplisitt.
 *
 * v1: ignorerer input og returnerer en tydelig merket eksempel-skår.
 */
export function welfareScore(_input: IngredientScoringInput): Score {
  return makeExampleScore({
    dimension: "welfare",
    value: 65,
    confidence: 0.1,
    formulaVersion: FORMULA_VERSIONS.welfare,
    summary: "Foreløpig eksempel-skår for dyrevelferd.",
    caveats: ["Velferdsindikatorer og kildedata er ikke implementert ennå."],
  });
}

import type { Score } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { makeExampleScore } from "./internal";
import type { IngredientScoringInput } from "./types";

/**
 * TODO(hedonism): Reell nytelses-/hedonismeskår er iboende subjektiv og må
 * baseres på en tydelig, dokumentert metodikk (f.eks. strukturerte
 * smaksvurderinger), ikke gjetting. Usikkerheten vil typisk være høy.
 *
 * v1: ignorerer input og returnerer en tydelig merket eksempel-skår.
 */
export function hedonismScore(input: IngredientScoringInput): Score {
  return makeExampleScore({
    subjectType: "ingredient",
    subjectId: input.ingredient.id,
    dimension: "hedonism",
    value: 70,
    confidence: 0.1,
    formulaVersion: FORMULA_VERSIONS.hedonism,
    summary: "Foreløpig eksempel-skår for nytelse.",
    caveats: ["Metodikk for smaks-/nytelsesvurdering er ikke implementert ennå."],
  });
}

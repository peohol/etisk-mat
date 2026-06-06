import type { Score } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { makeExampleScore } from "./internal";
import type { IngredientScoringInput } from "./types";

/**
 * TODO(ethics): Reell etikkskår skal baseres på kildebelagte forhold som
 * arbeidsforhold, handelsrettferdighet og sertifiseringer. Dimensjonen må
 * defineres tydelig og avgrenses mot helse, miljø og dyrevelferd.
 *
 * v1: ignorerer input og returnerer en tydelig merket eksempel-skår.
 */
export function ethicsScore(input: IngredientScoringInput): Score {
  return makeExampleScore({
    subjectType: "ingredient",
    subjectId: input.ingredient.id,
    dimension: "ethics",
    value: 62,
    confidence: 0.1,
    formulaVersion: FORMULA_VERSIONS.ethics,
    summary: "Foreløpig eksempel-skår for etikk.",
    caveats: ["Etiske indikatorer og kildedata er ikke implementert ennå."],
  });
}

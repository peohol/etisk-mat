import type { Score } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { makeExampleScore } from "./internal";
import type { IngredientScoringInput } from "./types";

/**
 * TODO(environment): Reell miljøskår skal beregnes fra livsløpsdata
 * (f.eks. kg CO2e per kg, vann- og arealbruk) fra kildebelagte databaser,
 * vektet etter masse i kanoniske enheter.
 *
 * v1: ignorerer input og returnerer en tydelig merket eksempel-skår.
 */
export function environmentScore(input: IngredientScoringInput): Score {
  return makeExampleScore({
    subjectType: "ingredient",
    subjectId: input.ingredient.id,
    dimension: "environment",
    value: 55,
    confidence: 0.1,
    formulaVersion: FORMULA_VERSIONS.environment,
    summary: "Foreløpig eksempel-skår for miljø.",
    caveats: ["Livsløps- og utslippsdata er ikke implementert ennå."],
  });
}

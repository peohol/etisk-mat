// Skåringsmodul (v1).
// VIKTIG: Dette er ikke vitenskapelig ferdig. Funksjonene er versjonerte
// placeholdere som returnerer tydelig merkede eksempel-skårer.

export { FORMULA_VERSIONS, EXAMPLE_COMPUTED_AT } from "./versions";
export type { FormulaKey } from "./versions";
export type {
  IngredientScoringInput,
  RecipeScoringInput,
  ResolvedRecipeIngredient,
} from "./types";

export { healthScore } from "./health";
export { environmentScore } from "./environment";
export { welfareScore } from "./welfare";
export { ethicsScore } from "./ethics";
export { hedonismScore } from "./hedonism";
export { scoreRecipe } from "./recipe";

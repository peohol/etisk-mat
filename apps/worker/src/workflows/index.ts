import type { PlannedWorkflow } from "./types";
import { standardizeRecipeWorkflow } from "./standardizeRecipe";
import { buildIngredientWorkflow } from "./buildIngredient";
import { canonicalizeIngredientWorkflow } from "./canonicalizeIngredient";
import { scoreRecipeWorkflow } from "./scoreRecipe";

export type { PlannedWorkflow } from "./types";

export { standardizeRecipe } from "./standardizeRecipe";
export type {
  StandardizeRecipeInput,
  StandardizeRecipeOptions,
} from "./standardizeRecipe";

export { buildIngredient } from "./buildIngredient";
export type {
  BuildIngredientInput,
  BuildIngredientOptions,
} from "./buildIngredient";

export { canonicalizeIngredient } from "./canonicalizeIngredient";
export type {
  CanonicalizeIngredientInput,
  CanonicalizeIngredientOptions,
} from "./canonicalizeIngredient";

export const workflows: PlannedWorkflow[] = [
  standardizeRecipeWorkflow,
  buildIngredientWorkflow,
  canonicalizeIngredientWorkflow,
  scoreRecipeWorkflow,
];

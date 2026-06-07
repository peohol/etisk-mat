import type { PlannedWorkflow } from "./types";
import { standardizeRecipeWorkflow } from "./standardizeRecipe";
import { buildIngredientWorkflow } from "./buildIngredient";
import { scoreRecipeWorkflow } from "./scoreRecipe";

export type { PlannedWorkflow } from "./types";

export const workflows: PlannedWorkflow[] = [
  standardizeRecipeWorkflow,
  buildIngredientWorkflow,
  scoreRecipeWorkflow,
];

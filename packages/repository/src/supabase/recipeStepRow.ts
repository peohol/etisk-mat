import { RecipeStep } from "@etisk-mat/domain";

/**
 * Rad i `recipe_steps` (snake_case). Liste-/strukturfelt er `jsonb`. `provenance_run_id` er
 * radmetadata (hvilken kjøring som produserte steget) og inngår IKKE i domenets `RecipeStep`.
 */
export interface RecipeStepRow {
  recipe_id: string;
  position: number;
  step_id: string;
  kind: string;
  step_text: string;
  timer: unknown;
  sensory_cue: string | null;
  ingredient_refs: unknown;
  equipment: unknown;
  depends_on: unknown;
  provenance_run_id: string | null;
}

/** Lagringsuavhengig port for `recipe_steps` (steg som en per-oppskrift-samling). */
export interface RecipeStepRowStore {
  /** Erstatter ALLE steg for en oppskrift atomisk. `steps` er validerte RecipeStep (domeneform). */
  replaceSteps(recipeId: string, steps: unknown[], provenanceRunId: string | null): Promise<void>;
  selectByRecipeId(recipeId: string): Promise<RecipeStepRow[]>;
  /** Posisjonene i `recipe_ingredients` for oppskriften (til pre-sjekk av ingredient-refs). */
  selectIngredientPositions(recipeId: string): Promise<number[]>;
}

/** Mapper en lagret rad tilbake til et validert `RecipeStep`. */
export function fromRecipeStepRow(row: RecipeStepRow): RecipeStep {
  return RecipeStep.parse({
    id: row.step_id,
    order: row.position,
    kind: row.kind,
    text: row.step_text,
    ingredientRefs: Array.isArray(row.ingredient_refs) ? row.ingredient_refs : [],
    equipment: Array.isArray(row.equipment) ? row.equipment : [],
    dependsOn: Array.isArray(row.depends_on) ? row.depends_on : [],
    ...(row.timer !== null && typeof row.timer === "object" ? { timer: row.timer } : {}),
    ...(row.sensory_cue !== null ? { sensoryCue: row.sensory_cue } : {}),
  });
}

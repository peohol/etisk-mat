import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { RecipeStepRow, RecipeStepRowStore } from "./recipeStepRow";

const RECIPE_STEPS = "recipe_steps";
const RECIPE_INGREDIENTS = "recipe_ingredients";

/**
 * Supabase-adapter for `recipe_steps`.
 *
 * Skriving går via den transaksjonelle `replace_recipe_steps`-RPC-en, slik at alle stegene for en
 * oppskrift byttes ut ATOMISK. Lesing henter stegene ordnet etter `position`.
 */
export function createSupabaseRecipeStepStore(client: SupabaseClient): RecipeStepRowStore {
  return {
    async replaceSteps(
      recipeId: string,
      steps: unknown[],
      provenanceRunId: string | null,
    ): Promise<void> {
      const { error } = await client.rpc("replace_recipe_steps", {
        p_recipe_id: recipeId,
        steps,
        p_provenance_run_id: provenanceRunId,
      });
      if (error) {
        throw new RepositoryError(`Supabase replace_recipe_steps feilet: ${error.message}`);
      }
    },

    async selectByRecipeId(recipeId: string): Promise<RecipeStepRow[]> {
      const { data, error } = await client
        .from(RECIPE_STEPS)
        .select("*")
        .eq("recipe_id", recipeId)
        .order("position");
      if (error) {
        throw new RepositoryError(`Supabase select (recipe_steps) feilet: ${error.message}`);
      }
      return (data ?? []) as RecipeStepRow[];
    },

    async selectIngredientPositions(recipeId: string): Promise<number[]> {
      const { data, error } = await client
        .from(RECIPE_INGREDIENTS)
        .select("position")
        .eq("recipe_id", recipeId);
      if (error) {
        throw new RepositoryError(
          `Supabase select (recipe_ingredients posisjoner) feilet: ${error.message}`,
        );
      }
      return ((data ?? []) as { position: number }[]).map((entry) => entry.position);
    },
  };
}

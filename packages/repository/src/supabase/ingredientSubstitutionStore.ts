import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientSubstitutionRow,
  IngredientSubstitutionRowStore,
} from "./ingredientSubstitutionRow";

const INGREDIENT_SUBSTITUTIONS = "ingredient_substitutions";
const RECIPE_INGREDIENTS = "recipe_ingredients";

/**
 * Supabase-adapter for `ingredient_substitutions`.
 *
 * Skriving går via den transaksjonelle `replace_ingredient_substitutions`-RPC-en, slik at alle
 * substitusjonene for en oppskrift byttes ut ATOMISK. Lesing henter dem ordnet etter linjeposisjon.
 */
export function createSupabaseIngredientSubstitutionStore(
  client: SupabaseClient,
): IngredientSubstitutionRowStore {
  return {
    async replaceSubstitutions(recipeId: string, substitutions: unknown[]): Promise<void> {
      const { error } = await client.rpc("replace_ingredient_substitutions", {
        p_recipe_id: recipeId,
        subs: substitutions,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase replace_ingredient_substitutions feilet: ${error.message}`,
        );
      }
    },

    async addSubstitution(recipeId: string, substitution: unknown): Promise<void> {
      const { error } = await client.rpc("add_ingredient_substitution", {
        p_recipe_id: recipeId,
        sub: substitution,
      });
      if (error) {
        throw new RepositoryError(`Supabase add_ingredient_substitution feilet: ${error.message}`);
      }
    },

    async deleteSubstitution(recipeId: string, substitutionId: string): Promise<void> {
      // Atomisk enkeltrad-sletting – rører ingen andre rader, så samtidige slett/innlegg ikke
      // overskriver hverandre (i motsetning til les-endre-skriv).
      const { error } = await client
        .from(INGREDIENT_SUBSTITUTIONS)
        .delete()
        .eq("id", substitutionId)
        .eq("recipe_id", recipeId);
      if (error) {
        throw new RepositoryError(
          `Supabase delete (ingredient_substitutions) feilet: ${error.message}`,
        );
      }
    },

    async selectByRecipeId(recipeId: string): Promise<IngredientSubstitutionRow[]> {
      const { data, error } = await client
        .from(INGREDIENT_SUBSTITUTIONS)
        .select("*")
        .eq("recipe_id", recipeId)
        .order("recipe_ingredient_position");
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_substitutions) feilet: ${error.message}`,
        );
      }
      return (data ?? []) as IngredientSubstitutionRow[];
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

import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { RecipeOverrideRow, RecipeOverrideRowStore } from "./recipeOverrideRow";

const RECIPE_OVERRIDES = "recipe_overrides";

/**
 * Supabase-adapter for `recipe_overrides` (ADR 0132). Skriving går via de atomiske RPC-ene
 * `upsert_recipe_override` / `delete_recipe_override` (service_role). Lesing henter alle overlegg, eller
 * ett per oppskrift (lese-stien).
 */
export function createSupabaseRecipeOverrideStore(client: SupabaseClient): RecipeOverrideRowStore {
  return {
    async upsertOverride(override: unknown): Promise<void> {
      const { error } = await client.rpc("upsert_recipe_override", { override });
      if (error) {
        throw new RepositoryError(`Supabase upsert_recipe_override feilet: ${error.message}`);
      }
    },

    async deleteOverride(recipeId: string): Promise<void> {
      const { error } = await client.rpc("delete_recipe_override", { p_recipe_id: recipeId });
      if (error) {
        throw new RepositoryError(`Supabase delete_recipe_override feilet: ${error.message}`);
      }
    },

    async selectAll(): Promise<RecipeOverrideRow[]> {
      const { data, error } = await client.from(RECIPE_OVERRIDES).select("*").order("recipe_id");
      if (error) {
        throw new RepositoryError(`Supabase select (recipe_overrides) feilet: ${error.message}`);
      }
      return (data ?? []) as RecipeOverrideRow[];
    },

    async selectByRecipeId(recipeId: string): Promise<RecipeOverrideRow | null> {
      const { data, error } = await client
        .from(RECIPE_OVERRIDES)
        .select("*")
        .eq("recipe_id", recipeId)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select (recipe_overrides) feilet: ${error.message}`);
      }
      return (data as RecipeOverrideRow | null) ?? null;
    },
  };
}

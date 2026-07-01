import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { RecipeOverrideAuditRow, RecipeOverrideAuditRowStore } from "./recipeOverrideAuditRow";

const TABLE = "recipe_override_audit";

/**
 * Supabase-adapter for `recipe_override_audit` (ADR 0132 slice 6). APPEND-ONLY: kun `insert` + lesninger,
 * ingen update/delete. Lesninger sorteres nyeste først (`recorded_at` synkende).
 */
export function createSupabaseRecipeOverrideAuditStore(
  client: SupabaseClient,
): RecipeOverrideAuditRowStore {
  return {
    async insert(row: RecipeOverrideAuditRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async selectByRecipe(recipeId: string): Promise<RecipeOverrideAuditRow[]> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("recipe_id", recipeId)
        .order("recorded_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeOverrideAuditRow[] | null) ?? [];
    },

    async selectAll(): Promise<RecipeOverrideAuditRow[]> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .order("recorded_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeOverrideAuditRow[] | null) ?? [];
    },
  };
}

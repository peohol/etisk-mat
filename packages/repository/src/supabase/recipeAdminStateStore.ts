import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { RecipeAdminStateRow, RecipeAdminStateRowStore } from "./recipeAdminStateRow";

const TABLE = "recipe_admin_state";

/** Supabase-adapter for `recipe_admin_state`. Upsert skjer på `recipe_slug`. */
export function createSupabaseRecipeAdminStateStore(
  client: SupabaseClient,
): RecipeAdminStateRowStore {
  return {
    async upsertBySlug(row: RecipeAdminStateRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row, { onConflict: "recipe_slug" });
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectBySlug(recipeSlug: string): Promise<RecipeAdminStateRow | null> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("recipe_slug", recipeSlug)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeAdminStateRow | null) ?? null;
    },

    async selectAll(): Promise<RecipeAdminStateRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeAdminStateRow[] | null) ?? [];
    },

    async deleteBySlug(recipeSlug: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .delete()
        .eq("recipe_slug", recipeSlug)
        .select("recipe_slug");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}

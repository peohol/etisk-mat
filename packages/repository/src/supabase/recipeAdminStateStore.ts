import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  RecipeAdminStateRow,
  RecipeAdminStateRowStore,
  RecipeVisibilityAuditRow,
  SetRecipeVisibilityArgs,
} from "./recipeAdminStateRow";

/** Supabase-adapter for `recipe_admin_state` og historikken i `recipe_visibility_audit`. */
export function createSupabaseRecipeAdminStateStore(
  client: SupabaseClient,
): RecipeAdminStateRowStore {
  return {
    async change(args: SetRecipeVisibilityArgs): Promise<unknown> {
      const { data, error } = await client.rpc("set_recipe_visibility", args);
      if (error) {
        throw new RepositoryError(`Supabase rpc feilet: ${error.message}`);
      }
      return data;
    },

    async selectAll(): Promise<RecipeAdminStateRow[]> {
      const { data, error } = await client.from("recipe_admin_state").select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeAdminStateRow[] | null) ?? [];
    },

    async selectHistory(recipeSlug: string): Promise<RecipeVisibilityAuditRow[]> {
      const { data, error } = await client
        .from("recipe_visibility_audit")
        .select("*")
        .eq("recipe_slug", recipeSlug)
        .order("recorded_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeVisibilityAuditRow[] | null) ?? [];
    },
  };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import type { IngredientNamePort } from "./ingredientNames";

const TABLE = "ingredient_search_terms";

/** Supabase-porten for ingrediensenes søkeord (#638). Synonymer ligger i aliasregisteret. */
export function createSupabaseIngredientNamePort(client: SupabaseClient): IngredientNamePort {
  return {
    listSearchTerms: async () => {
      const { data, error } = await client
        .from(TABLE)
        .select("ingredient_id,term")
        .order("created_at")
        .order("id");
      if (error) throw new Error(`Lesing av søkeord feilet: ${error.message}`);
      return ((data ?? []) as Array<{ ingredient_id: string; term: string }>).map((row) => ({
        ingredientId: row.ingredient_id,
        term: row.term,
      }));
    },
  };
}

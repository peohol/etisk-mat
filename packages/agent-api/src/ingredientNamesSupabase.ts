import type { SupabaseClient } from "@supabase/supabase-js";
import type { IngredientNamePort } from "./ingredientNames";

const TABLE = "ingredient_search_terms";
const UNIQUE_VIOLATION = "23505";

/** Supabase-porten for ingrediensenes søkeord (#638). Synonymer går via aliasregisteret. */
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
    addSearchTerm: async ({ ingredientId, term, createdBy }) => {
      const { error } = await client
        .from(TABLE)
        .insert({ ingredient_id: ingredientId, term, created_by: createdBy.slice(0, 200) });
      // Ordet finnes fra før på samme ingrediens: ønsket tilstand.
      if (error && error.code !== UNIQUE_VIOLATION) {
        throw new Error(`Lagring av søkeord feilet: ${error.message}`);
      }
    },
  };
}

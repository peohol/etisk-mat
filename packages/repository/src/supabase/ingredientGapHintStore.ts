import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientGapHintRow,
  IngredientGapHintRowStore,
} from "./ingredientGapHintRow";

const INGREDIENT_GAP_HINTS = "ingredient_gap_hints";

/**
 * Supabase-adapter for `ingredient_gap_hints` (Fase 5).
 *
 * Skriving går via de atomiske RPC-ene `upsert_ingredient_gap_hint` / `delete_ingredient_gap_hint`
 * (service_role). Lesing henter alle hint, nyeste først.
 */
export function createSupabaseIngredientGapHintStore(
  client: SupabaseClient,
): IngredientGapHintRowStore {
  return {
    async upsertHint(hint: unknown): Promise<void> {
      const { error } = await client.rpc("upsert_ingredient_gap_hint", { hint });
      if (error) {
        throw new RepositoryError(`Supabase upsert_ingredient_gap_hint feilet: ${error.message}`);
      }
    },

    async deleteHint(ingredientId: string, dimension: string): Promise<void> {
      const { error } = await client.rpc("delete_ingredient_gap_hint", {
        p_ingredient_id: ingredientId,
        p_dimension: dimension,
      });
      if (error) {
        throw new RepositoryError(`Supabase delete_ingredient_gap_hint feilet: ${error.message}`);
      }
    },

    async selectAll(): Promise<IngredientGapHintRow[]> {
      const { data, error } = await client
        .from(INGREDIENT_GAP_HINTS)
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select (ingredient_gap_hints) feilet: ${error.message}`);
      }
      return (data ?? []) as IngredientGapHintRow[];
    },
  };
}

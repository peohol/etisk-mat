import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientWelfareSourceRow,
  IngredientWelfareSourceRowStore,
} from "./ingredientWelfareSourceRow";

const INGREDIENT_WELFARE_SOURCES = "ingredient_welfare_sources";

/**
 * Supabase-adapter for `ingredient_welfare_sources` (ADR 0131-speil).
 *
 * Skriving går via de atomiske RPC-ene `upsert_ingredient_welfare_source` /
 * `delete_ingredient_welfare_source` (service_role). Lesing henter alle klassifiseringer ordnet etter
 * ingrediens-id.
 */
export function createSupabaseIngredientWelfareSourceStore(
  client: SupabaseClient,
): IngredientWelfareSourceRowStore {
  return {
    async upsertWelfareSource(welfare: unknown): Promise<void> {
      const { error } = await client.rpc("upsert_ingredient_welfare_source", { welfare });
      if (error) {
        throw new RepositoryError(
          `Supabase upsert_ingredient_welfare_source feilet: ${error.message}`,
        );
      }
    },

    async deleteWelfareSource(ingredientId: string): Promise<void> {
      const { error } = await client.rpc("delete_ingredient_welfare_source", {
        p_ingredient_id: ingredientId,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase delete_ingredient_welfare_source feilet: ${error.message}`,
        );
      }
    },

    async selectAll(): Promise<IngredientWelfareSourceRow[]> {
      const { data, error } = await client
        .from(INGREDIENT_WELFARE_SOURCES)
        .select("*")
        .order("ingredient_id");
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_welfare_sources) feilet: ${error.message}`,
        );
      }
      return (data ?? []) as IngredientWelfareSourceRow[];
    },
  };
}

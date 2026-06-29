import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientDataBorrowRow,
  IngredientDataBorrowRowStore,
} from "./ingredientDataBorrowRow";

const INGREDIENT_DATA_BORROWS = "ingredient_data_borrows";

/**
 * Supabase-adapter for `ingredient_data_borrows` (ADR 0131).
 *
 * Skriving går via de atomiske RPC-ene `upsert_ingredient_data_borrow` / `delete_ingredient_data_borrow`
 * (service_role). Lesing henter alle lån ordnet etter låntaker-id.
 */
export function createSupabaseIngredientDataBorrowStore(
  client: SupabaseClient,
): IngredientDataBorrowRowStore {
  return {
    async upsertBorrow(borrow: unknown): Promise<void> {
      const { error } = await client.rpc("upsert_ingredient_data_borrow", { borrow });
      if (error) {
        throw new RepositoryError(`Supabase upsert_ingredient_data_borrow feilet: ${error.message}`);
      }
    },

    async deleteBorrow(ingredientId: string): Promise<void> {
      const { error } = await client.rpc("delete_ingredient_data_borrow", {
        p_ingredient_id: ingredientId,
      });
      if (error) {
        throw new RepositoryError(`Supabase delete_ingredient_data_borrow feilet: ${error.message}`);
      }
    },

    async selectAll(): Promise<IngredientDataBorrowRow[]> {
      const { data, error } = await client
        .from(INGREDIENT_DATA_BORROWS)
        .select("*")
        .order("ingredient_id");
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_data_borrows) feilet: ${error.message}`,
        );
      }
      return (data ?? []) as IngredientDataBorrowRow[];
    },
  };
}

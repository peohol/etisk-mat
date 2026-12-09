import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientPriceSnapshotRow,
  IngredientPriceSnapshotRowStore,
} from "./ingredientPriceSnapshotRow";

/**
 * Supabase-adapter for `ingredient_price_snapshots` (ADR 0177). Skriving går via RPC-ene
 * `insert_ingredient_price_snapshot` / `retract_ingredient_price_snapshot` (service_role); databasen
 * selv nekter endring og sletting av rader.
 */
export function createSupabaseIngredientPriceSnapshotStore(
  client: SupabaseClient,
): IngredientPriceSnapshotRowStore {
  return {
    async insertSnapshot(snapshot: unknown): Promise<string> {
      const { data, error } = await client.rpc("insert_ingredient_price_snapshot", { snapshot });
      if (error) {
        throw new RepositoryError(
          `Supabase insert_ingredient_price_snapshot feilet: ${error.message}`,
        );
      }
      return String(data);
    },

    async retractSnapshot(id: string, reason: string): Promise<boolean> {
      const { data, error } = await client.rpc("retract_ingredient_price_snapshot", {
        p_id: id,
        p_reason: reason,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase retract_ingredient_price_snapshot feilet: ${error.message}`,
        );
      }
      return data === true;
    },

    async selectAll(): Promise<IngredientPriceSnapshotRow[]> {
      const { data, error } = await client
        .from("ingredient_price_snapshots")
        .select("*")
        .order("created_at")
        .order("id");
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_price_snapshots) feilet: ${error.message}`,
        );
      }
      return (data ?? []) as IngredientPriceSnapshotRow[];
    },
  };
}

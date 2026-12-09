import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientPriceSnapshotRow,
  IngredientPriceSnapshotRowStore,
} from "./ingredientPriceSnapshotRow";

const PAGE_SIZE = 500;

/**
 * Supabase-adapter for `ingredient_price_snapshots` (ADR 0177). Skriving går via RPC-ene
 * `insert_ingredient_price_snapshot` / `retract_ingredient_price_snapshot` (service_role); databasen
 * selv nekter endring og sletting av rader. Lesing går via viewet
 * `ingredient_price_snapshots_current` (gjeldende rad per ingrediens).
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

    async selectRetracted(id: string): Promise<boolean | null> {
      const { data, error } = await client
        .from("ingredient_price_snapshots")
        .select("retracted_at")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_price_snapshots) feilet: ${error.message}`,
        );
      }
      if (!data) return null;
      return (data as { retracted_at: string | null }).retracted_at !== null;
    },

    async selectCurrent(): Promise<IngredientPriceSnapshotRow[]> {
      // Én rad per ingrediens, hentet side for side så ingenting kuttes av PostgREST-grensen.
      const rows: IngredientPriceSnapshotRow[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await client
          .from("ingredient_price_snapshots_current")
          .select("*")
          .order("ingredient_id")
          .range(from, from + PAGE_SIZE - 1);
        if (error) {
          throw new RepositoryError(
            `Supabase select (ingredient_price_snapshots_current) feilet: ${error.message}`,
          );
        }
        const page = (data ?? []) as IngredientPriceSnapshotRow[];
        rows.push(...page);
        if (page.length < PAGE_SIZE) return rows;
      }
    },
  };
}

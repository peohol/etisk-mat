import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  IngredientPriceSnapshotRow,
  IngredientPriceSnapshotRowStore,
} from "./ingredientPriceSnapshotRow";
import { createSupabaseVersionedSnapshotStore } from "./versionedSnapshotStore";

/**
 * Supabase-adapter for `ingredient_price_snapshots` (ADR 0177). Skriving går via RPC-ene
 * `insert_ingredient_price_snapshot` / `retract_ingredient_price_snapshot` (service_role); databasen
 * selv nekter endring og sletting av rader. Lesing går via viewet
 * `ingredient_price_snapshots_current` (gjeldende rad per ingrediens).
 */
export function createSupabaseIngredientPriceSnapshotStore(
  client: SupabaseClient,
): IngredientPriceSnapshotRowStore {
  return createSupabaseVersionedSnapshotStore<IngredientPriceSnapshotRow>(client, {
    table: "ingredient_price_snapshots",
    currentView: "ingredient_price_snapshots_current",
    insertRpc: "insert_ingredient_price_snapshot",
    retractRpc: "retract_ingredient_price_snapshot",
    orderBy: "ingredient_id",
  });
}

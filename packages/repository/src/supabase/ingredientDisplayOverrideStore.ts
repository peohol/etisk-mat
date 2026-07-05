import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientDisplayOverrideRow,
  IngredientDisplayOverrideRowStore,
} from "./ingredientDisplayOverrideRow";

const INGREDIENT_DISPLAY_OVERRIDES = "ingredient_display_overrides";

/**
 * Supabase-adapter for `ingredient_display_overrides` (ADR 0152-mønster).
 *
 * Skriving går via de atomiske RPC-ene `upsert_ingredient_display_override` /
 * `delete_ingredient_display_override` (service_role). Lesing henter alle overlegg ordnet etter
 * ingrediens-id.
 */
export function createSupabaseIngredientDisplayOverrideStore(
  client: SupabaseClient,
): IngredientDisplayOverrideRowStore {
  return {
    async upsertDisplayOverride(override: unknown): Promise<void> {
      const { error } = await client.rpc("upsert_ingredient_display_override", { override });
      if (error) {
        throw new RepositoryError(
          `Supabase upsert_ingredient_display_override feilet: ${error.message}`,
        );
      }
    },

    async deleteDisplayOverride(ingredientId: string): Promise<void> {
      const { error } = await client.rpc("delete_ingredient_display_override", {
        p_ingredient_id: ingredientId,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase delete_ingredient_display_override feilet: ${error.message}`,
        );
      }
    },

    async selectAll(): Promise<IngredientDisplayOverrideRow[]> {
      const { data, error } = await client
        .from(INGREDIENT_DISPLAY_OVERRIDES)
        .select("*")
        .order("ingredient_id");
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_display_overrides) feilet: ${error.message}`,
        );
      }
      return (data ?? []) as IngredientDisplayOverrideRow[];
    },
  };
}

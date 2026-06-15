import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { ShoppingListRow, ShoppingListRowStore } from "./shoppingListRow";

const TABLE = "shopping_lists";

/** Supabase-adapter for `shopping_lists` (én rad per bruker, upsert på user_id). */
export function createSupabaseShoppingListStore(client: SupabaseClient): ShoppingListRowStore {
  return {
    async upsert(row: ShoppingListRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row, { onConflict: "user_id" });
      if (error) throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
    },

    async selectByUser(userId: string): Promise<ShoppingListRow | null> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      return (data as ShoppingListRow | null) ?? null;
    },

    async deleteByUser(userId: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .delete()
        .eq("user_id", userId)
        .select("user_id");
      if (error) throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { FavoriteRow, FavoriteRowStore } from "./favoriteRow";

const TABLE = "favorites";
const UNIQUE_VIOLATION = "23505";

/** Supabase-adapter for `favorites`. */
export function createSupabaseFavoriteStore(client: SupabaseClient): FavoriteRowStore {
  return {
    async insert(row: FavoriteRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError(
            "Favorite",
            `${row.user_id}/${row.kind}/${row.subject_id}`,
          );
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<FavoriteRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      return (data as FavoriteRow | null) ?? null;
    },

    async selectByUser(userId: string): Promise<FavoriteRow[]> {
      const { data, error } = await client.from(TABLE).select("*").eq("user_id", userId);
      if (error) throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      return (data as FavoriteRow[] | null) ?? [];
    },

    async selectAll(): Promise<FavoriteRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      return (data as FavoriteRow[] | null) ?? [];
    },

    async deleteById(id: string): Promise<boolean> {
      const { data, error } = await client.from(TABLE).delete().eq("id", id).select("id");
      if (error) throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}

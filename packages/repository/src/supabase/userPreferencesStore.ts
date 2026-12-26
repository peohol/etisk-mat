import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { UserPreferencesRow, UserPreferencesRowStore } from "./userPreferencesRow";

const TABLE = "user_preferences";
const UNIQUE_VIOLATION = "23505";

/** Supabase-adapter for `user_preferences` (én rad per bruker). */
export function createSupabaseUserPreferencesStore(
  client: SupabaseClient,
): UserPreferencesRowStore {
  return {
    async insert(row: UserPreferencesRow): Promise<boolean> {
      const { error } = await client.from(TABLE).insert(row);
      if (error?.code === UNIQUE_VIOLATION) return false;
      if (error) throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      return true;
    },

    async replace(row: UserPreferencesRow, expectedUpdatedAt: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .update(row)
        .eq("user_id", row.user_id)
        .eq("updated_at", expectedUpdatedAt)
        .select("user_id");
      if (error) throw new RepositoryError(`Supabase update feilet: ${error.message}`);
      return ((data as unknown[] | null) ?? []).length > 0;
    },

    async selectByUser(userId: string): Promise<UserPreferencesRow | null> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      return (data as UserPreferencesRow | null) ?? null;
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

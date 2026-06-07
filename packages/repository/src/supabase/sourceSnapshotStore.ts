import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { SourceSnapshotRow, SourceSnapshotRowStore } from "./sourceSnapshotRow";

const TABLE = "source_snapshots";
const UNIQUE_VIOLATION = "23505";

/** Supabase-adapter for `source_snapshots`. Tynn; validering/policy ligger i repository-laget. */
export function createSupabaseSourceSnapshotStore(client: SupabaseClient): SourceSnapshotRowStore {
  return {
    async insert(row: SourceSnapshotRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("SourceSnapshot", row.id);
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async upsert(row: SourceSnapshotRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row);
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<SourceSnapshotRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as SourceSnapshotRow | null) ?? null;
    },

    async selectAll(): Promise<SourceSnapshotRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as SourceSnapshotRow[] | null) ?? [];
    },

    async deleteById(id: string): Promise<boolean> {
      const { data, error } = await client.from(TABLE).delete().eq("id", id).select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}

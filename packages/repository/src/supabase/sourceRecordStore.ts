import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { SourceRecordRow, SourceRecordRowStore } from "./sourceRecordRow";

const TABLE = "source_records";
const UNIQUE_VIOLATION = "23505";

/**
 * Supabase-adapter for `source_records`. Implementerer rad-porten ved hjelp av en
 * server-side Supabase-klient. Holdes tynn; all validering/policy ligger i repository-laget.
 */
export function createSupabaseSourceRecordStore(client: SupabaseClient): SourceRecordRowStore {
  return {
    async insert(row: SourceRecordRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("SourceRecord", row.id);
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async upsert(row: SourceRecordRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row);
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<SourceRecordRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as SourceRecordRow | null) ?? null;
    },

    async selectAll(): Promise<SourceRecordRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as SourceRecordRow[] | null) ?? [];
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

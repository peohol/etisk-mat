import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { ScoreReferenceChecker, ScoreRow, ScoreRowStore } from "./scoreRow";

const TABLE = "scores";
const PROVENANCE_RUNS = "provenance_runs";
const UNIQUE_VIOLATION = "23505";

/** Supabase-adapter for `scores`. Én tabell uten barn – ingen RPC nødvendig. */
export function createSupabaseScoreStore(client: SupabaseClient): ScoreRowStore {
  return {
    async insert(row: ScoreRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("Score", row.id);
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async upsert(row: ScoreRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row);
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<ScoreRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ScoreRow | null) ?? null;
    },

    async selectAll(): Promise<ScoreRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ScoreRow[] | null) ?? [];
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

/** Referansesjekk backet av Supabase: sjekker at en provenance_run finnes (lett spørring). */
export function createSupabaseScoreReferenceChecker(client: SupabaseClient): ScoreReferenceChecker {
  return {
    async provenanceRunExists(id: string): Promise<boolean> {
      const { data, error } = await client
        .from(PROVENANCE_RUNS)
        .select("id")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select (provenance_runs) feilet: ${error.message}`);
      }
      return data !== null;
    },
  };
}

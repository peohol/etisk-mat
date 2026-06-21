import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { EvidenceItemQuery, EvidenceItemRow, EvidenceItemRowStore } from "./evidenceItemRow";

const TABLE = "evidence_items";
const UNIQUE_VIOLATION = "23505";

/** Supabase-adapter for `evidence_items`. Tynn; validering/referansesjekk ligger i repository-laget. */
export function createSupabaseEvidenceItemStore(client: SupabaseClient): EvidenceItemRowStore {
  return {
    async insert(row: EvidenceItemRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("EvidenceItem", row.id);
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async upsert(row: EvidenceItemRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row);
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<EvidenceItemRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as EvidenceItemRow | null) ?? null;
    },

    async selectAll(): Promise<EvidenceItemRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as EvidenceItemRow[] | null) ?? [];
    },

    async selectWhere(query: EvidenceItemQuery): Promise<EvidenceItemRow[]> {
      // Bygg en avgrenset spørring: kun de satte filterfeltene blir .eq-betingelser i databasen.
      let builder = client.from(TABLE).select("*");
      if (query.subjectType !== undefined) builder = builder.eq("subject_type", query.subjectType);
      if (query.subjectId !== undefined) builder = builder.eq("subject_id", query.subjectId);
      if (query.dimension !== undefined) builder = builder.eq("dimension", query.dimension);
      if (query.valueBasis !== undefined) builder = builder.eq("value_basis", query.valueBasis);
      const { data, error } = await builder;
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as EvidenceItemRow[] | null) ?? [];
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

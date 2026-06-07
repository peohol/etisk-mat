import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type {
  AttributeProvenanceRow,
  AttributeProvenanceRowStore,
  AttributeReferenceChecker,
  StoredAttributeProvenance,
} from "./attributeProvenanceRow";
import { createSupabaseProvenanceRunReferenceChecker } from "./provenanceRunReferenceChecker";

const TABLE = "attribute_provenance";
const EVIDENCE_LINK = "attribute_provenance_evidence";
const SOURCE_LINK = "attribute_provenance_sources";
const EVIDENCE_ITEMS = "evidence_items";
const SOURCE_SNAPSHOTS = "source_snapshots";
const UNIQUE_VIOLATION = "23505";

interface EvidenceLinkRow {
  attribute_provenance_id: string;
  evidence_id: string;
}

interface SourceLinkRow {
  attribute_provenance_id: string;
  source_snapshot_id: string;
}

/**
 * Supabase-adapter for `attribute_provenance` + koblingstabellene.
 *
 * Skriving (insert/upsert) går via transaksjonelle Postgres-funksjoner
 * (`insert_attribute_provenance` / `upsert_attribute_provenance`), slik at raden og
 * bevis-/kilde-koblingene lagres ATOMISK – feiler en del, rulles alt tilbake. evidence/source
 * dedupliseres i SQL (sett-semantikk). Lesing/sletting bruker tabellene direkte (koblinger
 * slettes via ON DELETE CASCADE).
 */
export function createSupabaseAttributeProvenanceStore(
  client: SupabaseClient,
): AttributeProvenanceRowStore {
  async function selectLinks(
    id: string,
  ): Promise<{ evidenceIds: string[]; sourceIds: string[] }> {
    const { data: evData, error: evError } = await client
      .from(EVIDENCE_LINK)
      .select("evidence_id")
      .eq("attribute_provenance_id", id);
    if (evError) {
      throw new RepositoryError(`Supabase select (${EVIDENCE_LINK}) feilet: ${evError.message}`);
    }
    const { data: srcData, error: srcError } = await client
      .from(SOURCE_LINK)
      .select("source_snapshot_id")
      .eq("attribute_provenance_id", id);
    if (srcError) {
      throw new RepositoryError(`Supabase select (${SOURCE_LINK}) feilet: ${srcError.message}`);
    }
    return {
      evidenceIds: ((evData as { evidence_id: string }[] | null) ?? []).map((r) => r.evidence_id),
      sourceIds: ((srcData as { source_snapshot_id: string }[] | null) ?? []).map(
        (r) => r.source_snapshot_id,
      ),
    };
  }

  return {
    async insert(
      row: AttributeProvenanceRow,
      evidenceIds: string[],
      sourceIds: string[],
    ): Promise<void> {
      const { error } = await client.rpc("insert_attribute_provenance", {
        record: row,
        evidence_ids: evidenceIds,
        source_ids: sourceIds,
      });
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("AttributeProvenance", row.id);
        }
        throw new RepositoryError(`Supabase insert_attribute_provenance feilet: ${error.message}`);
      }
    },

    async upsert(
      row: AttributeProvenanceRow,
      evidenceIds: string[],
      sourceIds: string[],
    ): Promise<void> {
      const { error } = await client.rpc("upsert_attribute_provenance", {
        record: row,
        evidence_ids: evidenceIds,
        source_ids: sourceIds,
      });
      if (error) {
        throw new RepositoryError(`Supabase upsert_attribute_provenance feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<StoredAttributeProvenance | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const row = (data as AttributeProvenanceRow | null) ?? null;
      if (row === null) {
        return null;
      }
      const { evidenceIds, sourceIds } = await selectLinks(id);
      return { row, evidenceIds, sourceIds };
    },

    async selectAll(): Promise<StoredAttributeProvenance[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const rows = (data as AttributeProvenanceRow[] | null) ?? [];

      const { data: evData, error: evError } = await client
        .from(EVIDENCE_LINK)
        .select("attribute_provenance_id, evidence_id");
      if (evError) {
        throw new RepositoryError(`Supabase select (${EVIDENCE_LINK}) feilet: ${evError.message}`);
      }
      const { data: srcData, error: srcError } = await client
        .from(SOURCE_LINK)
        .select("attribute_provenance_id, source_snapshot_id");
      if (srcError) {
        throw new RepositoryError(`Supabase select (${SOURCE_LINK}) feilet: ${srcError.message}`);
      }

      const evByAttr = new Map<string, string[]>();
      for (const link of (evData as EvidenceLinkRow[] | null) ?? []) {
        const list = evByAttr.get(link.attribute_provenance_id) ?? [];
        list.push(link.evidence_id);
        evByAttr.set(link.attribute_provenance_id, list);
      }
      const srcByAttr = new Map<string, string[]>();
      for (const link of (srcData as SourceLinkRow[] | null) ?? []) {
        const list = srcByAttr.get(link.attribute_provenance_id) ?? [];
        list.push(link.source_snapshot_id);
        srcByAttr.set(link.attribute_provenance_id, list);
      }

      return rows.map((row) => ({
        row,
        evidenceIds: evByAttr.get(row.id) ?? [],
        sourceIds: srcByAttr.get(row.id) ?? [],
      }));
    },

    async deleteById(id: string): Promise<boolean> {
      // Koblingstabeller slettes via ON DELETE CASCADE.
      const { data, error } = await client.from(TABLE).delete().eq("id", id).select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}

/**
 * Referansesjekk backet av Supabase: bevis-, kilde-snapshot- og kjøring-eksistens
 * (lette spørringer mot `evidence_items` / `source_snapshots` / `provenance_runs`).
 */
export function createSupabaseAttributeReferenceChecker(
  client: SupabaseClient,
): AttributeReferenceChecker {
  async function exists(table: string, id: string): Promise<boolean> {
    const { data, error } = await client.from(table).select("id").eq("id", id).maybeSingle();
    if (error) {
      throw new RepositoryError(`Supabase select (${table}) feilet: ${error.message}`);
    }
    return data !== null;
  }
  return {
    async evidenceExists(id: string): Promise<boolean> {
      return exists(EVIDENCE_ITEMS, id);
    },
    async sourceSnapshotExists(id: string): Promise<boolean> {
      return exists(SOURCE_SNAPSHOTS, id);
    },
    // provenanceRunExists gjenbrukes fra den delte porten (samme spørring mot provenance_runs).
    ...createSupabaseProvenanceRunReferenceChecker(client),
  };
}

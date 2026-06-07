import { SourceMetadata } from "@etisk-mat/domain";

/** Rad i `source_snapshots`-tabellen (snake_case). Speiler SourceMetadata. */
export interface SourceSnapshotRow {
  id: string;
  source_record_id: string | null;
  source_type: string;
  title: string;
  url: string | null;
  publisher: string | null;
  authors: string[] | null;
  published_at: string | null;
  retrieved_at: string;
  retrieval_method: string;
  reliability_tier: string;
  source_version: string | null;
  snapshot_hash: string | null;
  license: string | null;
  notes: string | null;
}

/** Lagringsuavhengig port for rad-I/O mot `source_snapshots`. */
export interface SourceSnapshotRowStore {
  insert(row: SourceSnapshotRow): Promise<void>;
  upsert(row: SourceSnapshotRow): Promise<void>;
  selectById(id: string): Promise<SourceSnapshotRow | null>;
  selectAll(): Promise<SourceSnapshotRow[]>;
  deleteById(id: string): Promise<boolean>;
}

/** Mapper en validert SourceMetadata (domene) til en databaserad. Ren funksjon. */
export function toSourceSnapshotRow(meta: SourceMetadata): SourceSnapshotRow {
  return {
    id: meta.id,
    source_record_id: meta.sourceRecordId ?? null,
    source_type: meta.sourceType,
    title: meta.title,
    url: meta.url ?? null,
    publisher: meta.publisher ?? null,
    authors: meta.authors ?? null,
    published_at: meta.publishedAt ?? null,
    retrieved_at: meta.retrievedAt,
    retrieval_method: meta.retrievalMethod,
    reliability_tier: meta.reliabilityTier,
    source_version: meta.sourceVersion ?? null,
    snapshot_hash: meta.snapshotHash ?? null,
    license: meta.license ?? null,
    notes: meta.notes ?? null,
  };
}

/** Mapper en databaserad tilbake til en validert SourceMetadata (domene). */
export function fromSourceSnapshotRow(row: SourceSnapshotRow): SourceMetadata {
  return SourceMetadata.parse({
    id: row.id,
    sourceRecordId: row.source_record_id ?? undefined,
    sourceType: row.source_type,
    title: row.title,
    url: row.url ?? undefined,
    publisher: row.publisher ?? undefined,
    authors: row.authors ?? undefined,
    publishedAt: row.published_at ?? undefined,
    retrievedAt: row.retrieved_at,
    retrievalMethod: row.retrieval_method,
    reliabilityTier: row.reliability_tier,
    sourceVersion: row.source_version ?? undefined,
    snapshotHash: row.snapshot_hash ?? undefined,
    license: row.license ?? undefined,
    notes: row.notes ?? undefined,
  });
}

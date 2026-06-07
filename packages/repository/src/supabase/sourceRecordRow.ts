import { SourceRecord } from "@etisk-mat/domain";

/** Rad i `source_records`-tabellen (snake_case, slik den lagres i Postgres). */
export interface SourceRecordRow {
  id: string;
  title: string;
  source_type: string;
  publisher: string | null;
  url: string | null;
  license: string | null;
  source_version: string | null;
  reliability_tier: string;
  approval_status: string;
  allowed_use: string;
  allowed_for_dimensions: string[];
  retrieval_methods_allowed: string[];
  update_cadence: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Lagringsuavhengig port for rad-I/O mot `source_records`. Repository-laget bruker
 * denne; en Supabase-adapter (se sourceRecordStore.ts) implementerer den. Dette
 * gjør repository-logikken testbar uten en faktisk database.
 */
export interface SourceRecordRowStore {
  /** Setter inn en ny rad. Kaster DuplicateEntityError ved id-konflikt. */
  insert(row: SourceRecordRow): Promise<void>;
  /** Setter inn eller erstatter en rad basert på id. */
  upsert(row: SourceRecordRow): Promise<void>;
  selectById(id: string): Promise<SourceRecordRow | null>;
  selectAll(): Promise<SourceRecordRow[]>;
  /** Returnerer true hvis en rad ble slettet. */
  deleteById(id: string): Promise<boolean>;
}

/** Mapper en validert SourceRecord (domene) til en databaserad. Ren funksjon. */
export function toSourceRecordRow(record: SourceRecord): SourceRecordRow {
  return {
    id: record.id,
    title: record.title,
    source_type: record.sourceType,
    publisher: record.publisher ?? null,
    url: record.url ?? null,
    license: record.license ?? null,
    source_version: record.sourceVersion ?? null,
    reliability_tier: record.reliabilityTier,
    approval_status: record.approvalStatus,
    allowed_use: record.allowedUse,
    allowed_for_dimensions: record.allowedForDimensions,
    retrieval_methods_allowed: record.retrievalMethodsAllowed,
    update_cadence: record.updateCadence,
    notes: record.notes ?? null,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

/**
 * Mapper en databaserad tilbake til en SourceRecord (domene), og validerer mot
 * Zod-skjemaet i samme operasjon. Returnerer en validert domenetype, ikke en rå rad.
 */
export function fromSourceRecordRow(row: SourceRecordRow): SourceRecord {
  return SourceRecord.parse({
    id: row.id,
    title: row.title,
    sourceType: row.source_type,
    publisher: row.publisher ?? undefined,
    url: row.url ?? undefined,
    license: row.license ?? undefined,
    sourceVersion: row.source_version ?? undefined,
    reliabilityTier: row.reliability_tier,
    approvalStatus: row.approval_status,
    allowedUse: row.allowed_use,
    allowedForDimensions: row.allowed_for_dimensions,
    retrievalMethodsAllowed: row.retrieval_methods_allowed,
    updateCadence: row.update_cadence,
    notes: row.notes ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

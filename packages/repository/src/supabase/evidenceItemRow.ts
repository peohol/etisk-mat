import { EvidenceItem, type SourceMetadata } from "@etisk-mat/domain";

/**
 * Rad i `evidence_items`-tabellen (snake_case). Kilden er normalisert: raden bærer
 * `source_snapshot_id` (= EvidenceItem.source.id), ikke det innebygde source-objektet.
 */
export interface EvidenceItemRow {
  id: string;
  subject_type: string | null;
  subject_id: string | null;
  claim: string;
  dimension: string | null;
  value: number | null;
  value_unit: string | null;
  value_unit_text: string | null;
  value_basis: string | null;
  source_snapshot_id: string;
  confidence: number;
  retrieved_at: string;
  notes: string | null;
  provenance_run_id: string | null;
}

/** Filtre for et avgrenset uttrekk av `evidence_items` (alle felt valgfrie = ingen filtrering). */
export interface EvidenceItemQuery {
  subjectType?: string;
  subjectId?: string;
  dimension?: string;
  valueBasis?: string;
}

/** Lagringsuavhengig port for rad-I/O mot `evidence_items`. */
export interface EvidenceItemRowStore {
  insert(row: EvidenceItemRow): Promise<void>;
  upsert(row: EvidenceItemRow): Promise<void>;
  selectById(id: string): Promise<EvidenceItemRow | null>;
  selectAll(): Promise<EvidenceItemRow[]>;
  /**
   * Avgrenset uttrekk: filtrene pushes til databasen (ikke full-tabell-skann + JS-filtrering).
   * Brukes av leseflater som kun trenger ett subjekt/én dimensjon.
   */
  selectWhere(query: EvidenceItemQuery): Promise<EvidenceItemRow[]>;
  deleteById(id: string): Promise<boolean>;
}

/** Beholder kun rader som matcher alle satte filterfelt (felles for ekte og falske stores). */
export function matchesEvidenceQuery(row: EvidenceItemRow, query: EvidenceItemQuery): boolean {
  if (query.subjectType !== undefined && row.subject_type !== query.subjectType) return false;
  if (query.subjectId !== undefined && row.subject_id !== query.subjectId) return false;
  if (query.dimension !== undefined && row.dimension !== query.dimension) return false;
  if (query.valueBasis !== undefined && row.value_basis !== query.valueBasis) return false;
  return true;
}

/** Mapper en validert EvidenceItem til en databaserad. Det innebygde source lagres ikke her. */
export function toEvidenceItemRow(evidence: EvidenceItem): EvidenceItemRow {
  return {
    id: evidence.id,
    subject_type: evidence.subjectType ?? null,
    subject_id: evidence.subjectId ?? null,
    claim: evidence.claim,
    dimension: evidence.dimension ?? null,
    value: evidence.value ?? null,
    value_unit: evidence.valueUnit ?? null,
    value_unit_text: evidence.valueUnitText ?? null,
    value_basis: evidence.valueBasis ?? null,
    source_snapshot_id: evidence.source.id,
    confidence: evidence.confidence,
    retrieved_at: evidence.retrievedAt,
    notes: evidence.notes ?? null,
    provenance_run_id: evidence.provenanceRunId ?? null,
  };
}

/**
 * Mapper en databaserad + en oppløst kilde (snapshot) tilbake til en validert
 * EvidenceItem. `source` må være snapshotet som `row.source_snapshot_id` peker på.
 */
export function fromEvidenceItemRow(row: EvidenceItemRow, source: SourceMetadata): EvidenceItem {
  return EvidenceItem.parse({
    id: row.id,
    subjectType: row.subject_type ?? undefined,
    subjectId: row.subject_id ?? undefined,
    claim: row.claim,
    dimension: row.dimension ?? undefined,
    value: row.value ?? undefined,
    valueUnit: row.value_unit ?? undefined,
    valueUnitText: row.value_unit_text ?? undefined,
    valueBasis: row.value_basis ?? undefined,
    source,
    confidence: row.confidence,
    retrievedAt: row.retrieved_at,
    notes: row.notes ?? undefined,
    provenanceRunId: row.provenance_run_id ?? undefined,
  });
}

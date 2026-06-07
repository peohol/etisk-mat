import { AttributeProvenance } from "@etisk-mat/domain";
import type { ProvenanceRunReferenceChecker } from "./provenanceRunReferenceChecker";

/**
 * Rad i `attribute_provenance`-tabellen (snake_case). `evidenceIds`/`sourceIds` ligger i
 * koblingstabellene `attribute_provenance_evidence` / `attribute_provenance_sources`.
 */
export interface AttributeProvenanceRow {
  id: string;
  subject_type: string;
  subject_id: string;
  attribute: string;
  value: number | null;
  value_unit: string | null;
  confidence: number;
  provenance_run_id: string | null;
  notes: string | null;
  created_at: string;
}

/** En attribute_provenance-rad sammen med dens bevis-/kilde-id-er (fra koblingstabellene). */
export interface StoredAttributeProvenance {
  row: AttributeProvenanceRow;
  evidenceIds: string[];
  sourceIds: string[];
}

/**
 * Lagringsuavhengig port for `attribute_provenance` + koblingstabellene. Bevis-/kilde-koblingen
 * bundles med raden, slik at repository-laget kan behandle provenancen som ett aggregat.
 */
export interface AttributeProvenanceRowStore {
  insert(row: AttributeProvenanceRow, evidenceIds: string[], sourceIds: string[]): Promise<void>;
  upsert(row: AttributeProvenanceRow, evidenceIds: string[], sourceIds: string[]): Promise<void>;
  selectById(id: string): Promise<StoredAttributeProvenance | null>;
  selectAll(): Promise<StoredAttributeProvenance[]>;
  deleteById(id: string): Promise<boolean>;
}

/**
 * Referansesjekk-port for attributt-provenance. Gjenbruker den delte
 * `ProvenanceRunReferenceChecker` (`provenanceRunExists`) og legger til bevis- og
 * kilde-snapshot-eksistens.
 */
export interface AttributeReferenceChecker extends ProvenanceRunReferenceChecker {
  evidenceExists(id: string): Promise<boolean>;
  sourceSnapshotExists(id: string): Promise<boolean>;
}

/** Mapper en validert AttributeProvenance til en databaserad (uten join-id-er). */
export function toAttributeProvenanceRow(attr: AttributeProvenance): AttributeProvenanceRow {
  return {
    id: attr.id,
    subject_type: attr.subjectType,
    subject_id: attr.subjectId,
    attribute: attr.attribute,
    value: attr.value ?? null,
    value_unit: attr.valueUnit ?? null,
    confidence: attr.confidence,
    provenance_run_id: attr.provenanceRunId ?? null,
    notes: attr.notes ?? null,
    created_at: attr.createdAt,
  };
}

/** Mapper en databaserad + join-id-er tilbake til en validert AttributeProvenance. */
export function fromAttributeProvenanceRow(
  row: AttributeProvenanceRow,
  evidenceIds: string[],
  sourceIds: string[],
): AttributeProvenance {
  return AttributeProvenance.parse({
    id: row.id,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    attribute: row.attribute,
    value: row.value ?? undefined,
    valueUnit: row.value_unit ?? undefined,
    evidenceIds,
    sourceIds,
    confidence: row.confidence,
    provenanceRunId: row.provenance_run_id ?? undefined,
    createdAt: row.created_at,
    notes: row.notes ?? undefined,
  });
}

import { StoredEntityImage, type EntityImage } from "@etisk-mat/domain";

/**
 * Rad i `entity_images` (snake_case) – ETT bilde per entitet (oppskrift/ingrediens), ADR 0150.
 * Domenets discriminated union `source` er flatet ut til `source_kind` + `uploaded_by` /
 * `provenance_run_id` (CHECK-en i DB håndhever at ai_generated har provenance_run_id).
 */
export interface EntityImageRow {
  entity_type: string;
  entity_id: string;
  storage_path: string;
  alt_text: string | null;
  width: number;
  height: number;
  source_kind: string;
  uploaded_by: string | null;
  provenance_run_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `entity_images`. */
export interface EntityImageRowStore {
  /**
   * Setter inn / oppdaterer ÉN bilderad atomisk (upsert på (entity_type, entity_id)).
   * `image` er den UTFLATEDE jsonb-formen (camelCase + sourceKind/uploadedBy/provenanceRunId);
   * repository-laget validerer mot Zod og flater ut FØR kallet.
   */
  upsertImage(image: unknown): Promise<void>;
  /** Sletter ÉN bilderad (no-op hvis den ikke finnes). */
  deleteImage(entityType: string, entityId: string): Promise<void>;
  /** Henter alle bilderader, nyeste (sist oppdatert) først. */
  selectAll(): Promise<EntityImageRow[]>;
}

/** Flater domenets `source`-union ut til RPC-ens jsonb-form. */
export function toEntityImageRpcPayload(image: EntityImage): Record<string, unknown> {
  return {
    entityType: image.entityType,
    entityId: image.entityId,
    storagePath: image.storagePath,
    ...(image.altText !== undefined ? { altText: image.altText } : {}),
    width: image.width,
    height: image.height,
    sourceKind: image.source.kind,
    ...(image.source.kind === "manual_upload" && image.source.uploadedBy !== undefined
      ? { uploadedBy: image.source.uploadedBy }
      : {}),
    ...(image.source.kind === "ai_generated"
      ? { provenanceRunId: image.source.provenanceRunId }
      : {}),
  };
}

/** Mapper en lagret rad til en validert `StoredEntityImage` (gjenoppbygger source-unionen). */
export function fromEntityImageRow(row: EntityImageRow): StoredEntityImage {
  const source =
    row.source_kind === "ai_generated"
      ? { kind: "ai_generated", provenanceRunId: row.provenance_run_id }
      : {
          kind: "manual_upload",
          ...(row.uploaded_by !== null ? { uploadedBy: row.uploaded_by } : {}),
        };
  return StoredEntityImage.parse({
    entityType: row.entity_type,
    entityId: row.entity_id,
    storagePath: row.storage_path,
    ...(row.alt_text !== null ? { altText: row.alt_text } : {}),
    width: row.width,
    height: row.height,
    source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

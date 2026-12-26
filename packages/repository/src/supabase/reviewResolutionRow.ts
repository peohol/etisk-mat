import { ReviewResolution } from "@etisk-mat/domain";

/** Rad i `review_resolutions`-tabellen (snake_case). */
export interface ReviewResolutionRow {
  id: string;
  issue_id: string;
  action: string;
  free_text: string | null;
  structured_payload: Record<string, unknown> | null;
  reviewed_by: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `review_resolutions`. */
export interface ReviewResolutionRowStore {
  /** Upsert på `issue_id`: en ny beslutning ERSTATTER den forrige for samme issue. */
  upsertByIssue(row: ReviewResolutionRow): Promise<void>;
  /** Setter inn bare når issuet ikke har en beslutning. `false` når det allerede hadde en. */
  insertIfAbsent(row: ReviewResolutionRow): Promise<boolean>;
  /** Bytter ut nettopp raden med denne id-en, for samme issue. `false` når den ikke finnes lenger. */
  replaceById(previousId: string, row: ReviewResolutionRow): Promise<boolean>;
  selectById(id: string): Promise<ReviewResolutionRow | null>;
  selectByIssue(issueId: string): Promise<ReviewResolutionRow | null>;
  selectAll(): Promise<ReviewResolutionRow[]>;
  deleteByIssue(issueId: string): Promise<boolean>;
}

/** Mapper en validert ReviewResolution til en databaserad. `structuredPayload` lagres som jsonb. */
export function toReviewResolutionRow(resolution: ReviewResolution): ReviewResolutionRow {
  return {
    id: resolution.id,
    issue_id: resolution.issueId,
    action: resolution.action,
    free_text: resolution.freeText ?? null,
    structured_payload: resolution.structuredPayload ?? null,
    reviewed_by: resolution.reviewedBy ?? null,
    notes: resolution.notes ?? null,
    created_at: resolution.createdAt,
    updated_at: resolution.updatedAt,
  };
}

/** Mapper en databaserad tilbake til en validert ReviewResolution. */
export function fromReviewResolutionRow(row: ReviewResolutionRow): ReviewResolution {
  return ReviewResolution.parse({
    id: row.id,
    issueId: row.issue_id,
    action: row.action,
    ...(row.free_text !== null ? { freeText: row.free_text } : {}),
    ...(row.structured_payload !== null ? { structuredPayload: row.structured_payload } : {}),
    ...(row.reviewed_by !== null ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.notes !== null ? { notes: row.notes } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

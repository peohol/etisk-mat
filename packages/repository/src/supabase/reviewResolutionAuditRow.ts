import { ReviewResolutionAuditEntry } from "@etisk-mat/domain";

/** Rad i `review_resolution_audit`-tabellen (snake_case, ADR 0122). */
export interface ReviewResolutionAuditRow {
  id: string;
  issue_id: string;
  candidate_id: string | null;
  event: string;
  action: string;
  free_text: string | null;
  structured_payload: Record<string, unknown> | null;
  reviewed_by: string | null;
  notes: string | null;
  recorded_at: string;
}

/**
 * Lagringsuavhengig port for `review_resolution_audit`. APPEND-ONLY: kun `insert` (én ny rad per
 * hendelse) + lesninger. INGEN update/delete – loggen er uforanderlig (ADR 0122).
 */
export interface ReviewResolutionAuditRowStore {
  insert(row: ReviewResolutionAuditRow): Promise<void>;
  selectByIssue(issueId: string): Promise<ReviewResolutionAuditRow[]>;
  selectByCandidate(candidateId: string): Promise<ReviewResolutionAuditRow[]>;
  selectAll(): Promise<ReviewResolutionAuditRow[]>;
}

/** Mapper en validert `ReviewResolutionAuditEntry` til en databaserad. `structuredPayload` lagres som jsonb. */
export function toReviewResolutionAuditRow(
  entry: ReviewResolutionAuditEntry,
): ReviewResolutionAuditRow {
  return {
    id: entry.id,
    issue_id: entry.issueId,
    candidate_id: entry.candidateId ?? null,
    event: entry.event,
    action: entry.action,
    free_text: entry.freeText ?? null,
    structured_payload: entry.structuredPayload ?? null,
    reviewed_by: entry.reviewedBy ?? null,
    notes: entry.notes ?? null,
    recorded_at: entry.recordedAt,
  };
}

/** Mapper en databaserad tilbake til en validert `ReviewResolutionAuditEntry`. */
export function fromReviewResolutionAuditRow(
  row: ReviewResolutionAuditRow,
): ReviewResolutionAuditEntry {
  return ReviewResolutionAuditEntry.parse({
    id: row.id,
    issueId: row.issue_id,
    ...(row.candidate_id !== null ? { candidateId: row.candidate_id } : {}),
    event: row.event,
    action: row.action,
    ...(row.free_text !== null ? { freeText: row.free_text } : {}),
    ...(row.structured_payload !== null ? { structuredPayload: row.structured_payload } : {}),
    ...(row.reviewed_by !== null ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.notes !== null ? { notes: row.notes } : {}),
    recordedAt: row.recorded_at,
  });
}

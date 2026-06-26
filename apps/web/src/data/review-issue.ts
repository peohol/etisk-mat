import path from "node:path";
import { ReviewIssue, ReviewResolution, type ReviewResolutionAction } from "@etisk-mat/domain";
import { findPipelineDir, readJsonFile } from "./pipeline-admin";

/**
 * Web-data-laget for review-issues (ADR 0102/0103, Fase 3).
 *
 * «Filer som innboks, Supabase som fasit»: pipelinen skriver `ReviewIssue`-er som fil-artefakter under
 * `data/pipeline/issues/<candidateId>.json`; admin-flaten leser dem her (build-/request-time) og avgir
 * en `ReviewResolution` som lagres i Supabase. Robust mot manglende katalog/fil (tom tilstand) – appen
 * skal aldri krasje på dette.
 */

/** Leser review-issuene for én kandidat fra fil-køen. Tom liste hvis ingen artefakt finnes. */
export function loadReviewIssuesForCandidate(candidateId: string): ReviewIssue[] {
  const dir = findPipelineDir();
  if (dir === undefined) return [];
  const raw = readJsonFile(path.join(dir, "issues", `${candidateId}.json`));
  if (raw === undefined || typeof raw !== "object") return [];
  const issues = (raw as { issues?: unknown }).issues;
  if (!Array.isArray(issues)) return [];
  const parsed: ReviewIssue[] = [];
  for (const item of issues) {
    const result = ReviewIssue.safeParse(item);
    if (result.success) parsed.push(result.data);
  }
  return parsed;
}

/** Admin-input til en review-beslutning (oversettes til en validert `ReviewResolution`). */
export interface ReviewResolutionInput {
  issueId: string;
  action: ReviewResolutionAction;
  freeText?: string;
  structuredPayload?: Record<string, unknown>;
  reviewedBy?: string;
  notes?: string;
}

/**
 * Bygger en validert `ReviewResolution` fra admin-input. Tomme/blanke fritekstfelt utelates, slik at
 * skjemaets superRefine (f.eks. «set_quantity krever structuredPayload») håndhever kravene. Kaster
 * `ZodError` ved ugyldig kombinasjon – kalleren (server-action) fanger og viser en feil.
 */
export function buildReviewResolution(
  input: ReviewResolutionInput,
  opts: { id: string; now: string },
): ReviewResolution {
  const freeText = input.freeText?.trim() || undefined;
  const notes = input.notes?.trim() || undefined;
  const reviewedBy = input.reviewedBy?.trim() || undefined;
  return ReviewResolution.parse({
    id: opts.id,
    issueId: input.issueId,
    action: input.action,
    ...(freeText ? { freeText } : {}),
    ...(input.structuredPayload ? { structuredPayload: input.structuredPayload } : {}),
    ...(reviewedBy ? { reviewedBy } : {}),
    ...(notes ? { notes } : {}),
    createdAt: opts.now,
    updatedAt: opts.now,
  });
}

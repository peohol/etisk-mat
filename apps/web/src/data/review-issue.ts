import path from "node:path";
import {
  ReviewIssue,
  ReviewResolution,
  isSystemHandledDataGapIssue,
  pendingReviewIssues,
  type ReviewResolutionAction,
  type ReviewResolutionSnapshot,
} from "@etisk-mat/domain";
import {
  findPipelineDir,
  isSafePipelineSegment,
  readJsonFile,
  readJsonFiles,
} from "./pipeline-admin";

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
  if (dir === undefined || !isSafePipelineSegment(candidateId)) return [];
  return parseIssueArtifact(readJsonFile(path.join(dir, "issues", `${candidateId}.json`)));
}

/** Parser `{ issues: ReviewIssue[] }`-innholdet i ett issue-artefakt til validerte issues. */
function parseIssueArtifact(raw: unknown): ReviewIssue[] {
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

/**
 * Leser ALLE review-issues på tvers av kandidatene (hele `data/pipeline/issues/`-katalogen), flatet ut.
 * Tom liste hvis katalogen mangler. Brukes til aggregat-tellinger (admin-forsiden).
 */
export function loadAllReviewIssues(): ReviewIssue[] {
  const dir = findPipelineDir();
  if (dir === undefined) return [];
  return readJsonFiles(path.join(dir, "issues")).flatMap((file) => parseIssueArtifact(file.value));
}

/**
 * Oppskriftens åpne problemer (uten en lagret løsning). Datahull i ingrediensene (klima, pris, næring,
 * dyrevelferd, kcal-skalering) er et eget spor i agentkøen (ADR 0190) og er tatt ut. Ren funksjon.
 */
export function openRecipeProblems(
  issues: readonly ReviewIssue[],
  resolutions: readonly ReviewResolution[],
): ReviewIssue[] {
  return pendingReviewIssues(issues, resolutions).filter(
    (issue) => !isSystemHandledDataGapIssue(issue),
  );
}

/**
 * Bygger et audit-snapshot (ADR 0122) fra en resolusjon + kandidat-id. Ren funksjon, brukt av
 * agent-API-et når en løsning lagres. Tomme felt utelates, slik at
 * `buildReviewAuditEntry` (som krever payload for data-/strukturerte handlinger) håndhever kravene.
 */
export function reviewResolutionSnapshot(
  resolution: Pick<
    ReviewResolution,
    "issueId" | "action" | "freeText" | "structuredPayload" | "notes"
  >,
  candidateId: string,
): ReviewResolutionSnapshot {
  return {
    issueId: resolution.issueId,
    action: resolution.action,
    candidateId,
    ...(resolution.freeText ? { freeText: resolution.freeText } : {}),
    ...(resolution.structuredPayload ? { structuredPayload: resolution.structuredPayload } : {}),
    ...(resolution.notes ? { notes: resolution.notes } : {}),
  };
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

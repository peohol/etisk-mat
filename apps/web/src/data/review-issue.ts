import path from "node:path";
import {
  ReviewIssue,
  ReviewResolution,
  pendingReviewIssues,
  resolutionActionsForIssueKind,
  type ReviewIssueKind,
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
 * Resolusjons-handlingene admin faktisk kan velge for ETT issue, gitt issue-typen OG om kandidaten kan
 * re-inntas. `requeue` («kjør gjennom pipelinen på nytt») effektueres bare for `needs_review`-kandidater
 * – apply-CLI-et nekter å re-innta andre statuser (applyReviewIssuesCli). Å tilby det for en `published`
 * kandidat ville lukket issuet uten en faktisk re-kjøring (Codex P2). `canRequeue` skal derfor være sann
 * KUN når kandidaten er `needs_review`. Recipe-redigerende handlinger (`remove`/`set_quantity`) og
 * `dismiss` virker uavhengig av status og filtreres ikke.
 *
 * `choose_match` og `link_subrecipe` KREVER re-skåring: de endrer oppskriften (re-nøkler ingrediensen
 * hhv. setter `subRecipeId`), og apply-laget setter alltid `requeue = true` (skårene må regnes på nytt
 * mot den nye ingrediensen / underoppskriftens råvarer). Tilbys de på en kandidat som IKKE kan re-inntas,
 * ville admin lagret en endring som lukker issuet og endrer oppskriften, men re-skåringen nektes av
 * statusen – og etterlater stale skår-/review-artefakter (Codex P2). De filtreres derfor bort sammen med
 * `requeue` når `canRequeue` er usann. Ren funksjon.
 */
export function availableResolutionActions(
  kind: ReviewIssueKind,
  canRequeue: boolean,
): ReviewResolutionAction[] {
  const requeueDependent: ReviewResolutionAction[] = ["requeue", "choose_match", "link_subrecipe"];
  return resolutionActionsForIssueKind(kind).filter(
    (action) => !requeueDependent.includes(action) || canRequeue,
  );
}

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
 * Antall ÅPNE review-problemer (uten en resolusjon) gruppert per kandidat-id. Issues uten `candidateId`
 * utelates. Brukes til å vise et problem-antall + lenke per kandidat i pipeline-lista. Ren funksjon.
 */
export function openIssueCountByCandidate(
  issues: readonly ReviewIssue[],
  resolutions: readonly ReviewResolution[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const issue of pendingReviewIssues(issues, resolutions)) {
    if (issue.candidateId === undefined) continue;
    counts.set(issue.candidateId, (counts.get(issue.candidateId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Bygger et audit-snapshot (ADR 0122) fra en resolusjon + kandidat-id. Ren funksjon, delt av
 * `resolveIssue` (event `applied`) og `undoIssueResolution` (event `undone`) i admin-server-actions:
 * begge skal logge nøyaktig hva resolusjonen var. Tomme felt utelates, slik at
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

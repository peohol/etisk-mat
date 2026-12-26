import "server-only";
import {
  normalizeSourceUrlKey,
  submissionIdFromSourceUrl,
  type RecipeSubmission,
} from "@etisk-mat/domain";
import { submissionRoute } from "@etisk-mat/recipe-crawler";
import type { RecipeImportView } from "@etisk-mat/agent-api";
import { loadPipelineAdminData, type PipelineCandidateView } from "@/data/pipeline-admin";
import { loadCandidateRecipe } from "@/data/recipe-review";
import { getRecipeSubmissionRepository } from "@/lib/supabase/recipe-submission";
import { intakeDeadline, listRunRequests } from "./run-locks";

/**
 * Hvor innsendte oppskrifter er (ADR 0188): innsendingene leses fra `recipe_submissions`, og tilstanden
 * avledes av fil-køen på main (kandidatens kilde-URL peker til innsendingen).
 */

/** Kandidatene, slått opp på innsendingen de kom fra og på kildesiden de ble hentet fra. */
interface CandidateIndex {
  bySubmission: Map<string, PipelineCandidateView>;
  bySourceUrl: Map<string, PipelineCandidateView>;
}

function indexCandidates(candidates: readonly PipelineCandidateView[]): CandidateIndex {
  const index: CandidateIndex = { bySubmission: new Map(), bySourceUrl: new Map() };
  for (const candidate of candidates) {
    // Innsendinger fra før `submissionId` fantes på kandidaten, kjennes igjen på kilde-URL-en.
    const submissionId = candidate.submissionId ?? submissionIdFromSourceUrl(candidate.sourceUrl);
    if (submissionId) index.bySubmission.set(submissionId, candidate);
    index.bySourceUrl.set(normalizeSourceUrlKey(candidate.sourceUrl), candidate);
  }
  return index;
}

/** Alle innsendinger. Kaster ved lagringsfeil, så en feil aldri ser ut som «ingen innsendinger». */
async function loadSubmissions(): Promise<RecipeSubmission[]> {
  const repo = getRecipeSubmissionRepository();
  return repo ? repo.list() : [];
}

function describe(
  submission: RecipeSubmission,
  candidates: CandidateIndex,
  requested: Map<string, string>,
): RecipeImportView {
  const route = submissionRoute(submission);
  const candidate =
    candidates.bySubmission.get(submission.id) ??
    // Lenket til en side vi alt har: innsendingen følger den kandidaten.
    (route.kind === "approved_link"
      ? candidates.bySourceUrl.get(normalizeSourceUrlKey(route.page.url))
      : undefined);
  const state: RecipeImportView["state"] = candidate
    ? "in_pipeline"
    : submission.status === "discarded"
      ? "discarded"
      : submission.status === "queued"
        ? "taken_in"
        : route.kind === "external"
          ? "external_source"
          : "waiting_for_intake";
  return {
    submissionId: submission.id,
    sourceTitle: submission.sourceTitle ?? null,
    submittedAt: submission.createdAt,
    state,
    candidate: candidate
      ? {
          candidateId: candidate.id,
          status: candidate.status,
          recipeTitle: loadCandidateRecipe(candidate.id)?.title ?? candidate.sourceTitle ?? null,
        }
      : null,
    runRequestedAt: requested.get(submission.id) ?? null,
  };
}

/** Alle innsendinger med hvor de er nå. Kaster ved lagringsfeil. */
export async function loadRecipeImportViews(): Promise<RecipeImportView[]> {
  const [submissions, requests] = await Promise.all([
    loadSubmissions(),
    listRunRequests(intakeDeadline()),
  ]);
  // Lista er nyeste først, og den nyeste bestillingen per innsending gjelder.
  const requested = new Map(
    requests
      .filter((request) => request.type === "submission")
      .reverse()
      .map((request) => [request.id, request.requestedAt] as const),
  );
  const candidates = indexCandidates(loadPipelineAdminData().candidates);
  return submissions.map((submission) => describe(submission, candidates, requested));
}

import "server-only";
import {
  normalizeSourceUrlKey,
  submissionIdFromSourceUrl,
  type RecipeSubmission,
} from "@etisk-mat/domain";
import { submissionRoute } from "@etisk-mat/recipe-crawler";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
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

const describeCandidate = (candidate: PipelineCandidateView): RecipeImportView["candidate"] => ({
  candidateId: candidate.id,
  status: candidate.status,
  recipeTitle: loadCandidateRecipe(candidate.id)?.title ?? candidate.sourceTitle ?? null,
});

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
    candidate: candidate ? describeCandidate(candidate) : null,
    runRequestedAt: requested.get(submission.id) ?? null,
  };
}

/** Alle innsendinger med hvor de er nå, og kandidatene de er slått opp mot. Kaster ved lagringsfeil. */
async function loadImports() {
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
  const imports = submissions.map((submission) => ({
    submission,
    view: describe(submission, candidates, requested),
  }));
  return { imports, candidates };
}

/** Alle innsendinger med hvor de er nå. Kaster ved lagringsfeil. */
export async function loadRecipeImportViews(): Promise<RecipeImportView[]> {
  return (await loadImports()).imports.map(({ view }) => view);
}

const toUuid = createFixtureIdToUuidMapper();

/** Hvor en kildeside alt er. `submissionId` er `null` når den er hentet uten en innsending. */
export type KnownPage = Pick<RecipeImportView, "state" | "candidate"> & {
  submissionId: string | null;
};

/**
 * Oppslag på kildesidens adresse, og hvor mange innsendinger som venter på inntak. En forkastet innsending uten
 * kandidat regnes ikke som kjent, så siden kan sendes inn på nytt. Kaster ved lagringsfeil.
 * `newSubmissionId` er den samme for to samtidige innsendinger av siden, så databasen bare tar imot én.
 */
export async function loadKnownPages(): Promise<{
  find: (url: string) => KnownPage | undefined;
  newSubmissionId: (url: string) => string;
  waiting: number;
}> {
  const { imports, candidates } = await loadImports();
  const pages = new Map<string, KnownPage>();
  for (const [key, candidate] of candidates.bySourceUrl) {
    pages.set(key, {
      submissionId: null,
      state: "in_pipeline",
      candidate: describeCandidate(candidate),
    });
  }
  const discarded = new Map<string, number>();
  for (const { submission, view } of imports) {
    const route = submissionRoute(submission);
    if (route.kind !== "approved_link") continue;
    const key = normalizeSourceUrlKey(route.page.url);
    if (view.state === "discarded") {
      discarded.set(key, (discarded.get(key) ?? 0) + 1);
      continue;
    }
    const { submissionId, state, candidate } = view;
    pages.set(key, { submissionId, state, candidate });
  }
  return {
    find: (url) => pages.get(normalizeSourceUrlKey(url)),
    newSubmissionId: (url) => {
      const key = normalizeSourceUrlKey(url);
      return toUuid(`recipe-submission:${key}:${discarded.get(key) ?? 0}`);
    },
    waiting: imports.filter(({ view }) => view.state === "waiting_for_intake").length,
  };
}

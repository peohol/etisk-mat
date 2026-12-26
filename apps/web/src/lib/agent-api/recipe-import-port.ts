import "server-only";
import { createHash } from "node:crypto";
import {
  normalizeSourceUrlKey,
  submissionIdFromSourceUrl,
  type RecipeSubmission,
} from "@etisk-mat/domain";
import { submissionRoute } from "@etisk-mat/recipe-crawler";
import type { RecipeImportPort, RecipeImportView } from "@etisk-mat/agent-api";
import { loadPipelineAdminData, type PipelineCandidateView } from "@/data/pipeline-admin";
import { loadCandidateRecipe } from "@/data/recipe-review";
import { triggerPipelineRun } from "@/lib/pipeline-trigger";
import { getRecipeRerunRequestStore } from "@/lib/supabase/recipe-rerun-requests";
import { getRecipeSubmissionRepository } from "@/lib/supabase/recipe-submission";

/**
 * Nye oppskrifter fra admin for agentkøen (ADR 0188, trinn E): innsendingene leses fra
 * `recipe_submissions`, og hvor de er, avledes av fil-køen på main (kandidatens kilde-URL peker til
 * innsendingen). En ny kjøring låses per innsending i samme tabell som oppskriftskjøringene
 * (`recipe_rerun_requests`, nøkkel `submission:<id>`), så gjentatte kall ikke starter flere kjøringer.
 */

/** Hvor lenge en bedt kjøring låser innsendingen. */
const IMPORT_LOCK_HOURS = 2;
/** Prefikset som skiller innsendinger fra oppskrifter i kjøringslåsen. */
export const SUBMISSION_LOCK_PREFIX = "submission:";

const lockKey = (submissionId: string) => `${SUBMISSION_LOCK_PREFIX}${submissionId}`;
const lockBaseline = (submissionId: string) =>
  createHash("sha256").update(`intake:${submissionId}`).digest("hex");
const lockSince = () => new Date(Date.now() - IMPORT_LOCK_HOURS * 3_600_000).toISOString();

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

/** Siste bedte kjøring per innsending innenfor låsevinduet. */
async function runRequests(): Promise<Map<string, string>> {
  const store = getRecipeRerunRequestStore();
  if (!store) return new Map();
  const requested = new Map<string, string>();
  for (const request of await store.listSince(lockSince())) {
    if (!request.candidateId.startsWith(SUBMISSION_LOCK_PREFIX)) continue;
    const id = request.candidateId.slice(SUBMISSION_LOCK_PREFIX.length);
    if (!requested.has(id)) requested.set(id, request.requestedAt);
  }
  return requested;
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

async function loadViews(): Promise<RecipeImportView[]> {
  const [submissions, requested] = await Promise.all([loadSubmissions(), runRequests()]);
  const candidates = indexCandidates(loadPipelineAdminData().candidates);
  return submissions.map((submission) => describe(submission, candidates, requested));
}

export function createWebRecipeImportPort(): RecipeImportPort {
  return {
    list: loadViews,

    async get(submissionId) {
      return (await loadViews()).find((view) => view.submissionId === submissionId) ?? null;
    },

    async requestRun(submissionIds, reason) {
      const store = getRecipeRerunRequestStore();
      const claimed = store
        ? await store.claim(
            submissionIds.map((id) => ({ candidateId: lockKey(id), baseline: lockBaseline(id) })),
            "Agentkøen (follow_up_import)",
            lockSince(),
          )
        : submissionIds.map((id) => ({ id: "", candidateId: lockKey(id) }));
      const claimedIds = new Set(claimed.map((row) => row.candidateId));
      const toRun = submissionIds.filter((id) => claimedIds.has(lockKey(id)));
      const alreadyRunning = submissionIds.filter((id) => !claimedIds.has(lockKey(id)));
      if (toRun.length === 0) return { outcome: "already_running", alreadyRunning };

      const result = await triggerPipelineRun(
        `${reason} Kjør «pnpm pipeline intake-submissions» og deretter pipelinen for de nye innsendingene (${toRun.join(", ")}) – alt i ÉN kjøring og ÉN PR. Finnes det alt en åpen kjørings-PR, oppdater den i stedet for å lage en ny.`,
      );
      if (result.outcome !== "sent" && store) {
        // Ingen kjøring ble sendt: slipp egne låser, ellers ville innsendingene vært låst i to timer.
        try {
          await store.release(claimed.map((row) => row.id));
        } catch (error) {
          console.warn(
            `[recipe-imports] kjøringslåsen ble ikke sluppet: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      return alreadyRunning.length > 0 ? { ...result, alreadyRunning } : result;
    },
  };
}

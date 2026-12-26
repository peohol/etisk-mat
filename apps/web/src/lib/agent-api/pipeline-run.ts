import "server-only";
import type { PipelineRunPort, PipelineRunView, RecipeImportView } from "@etisk-mat/agent-api";
import { loadCandidateRecipe } from "@/data/recipe-review";
import { triggerPipelineRun, type TriggerPipelineResult } from "@/lib/pipeline-trigger";
import { getRecipeRerunRequestStore } from "@/lib/supabase/recipe-rerun-requests";
import { loadRecipeImportViews } from "./recipe-import-views";
import {
  candidateBaseline,
  RERUN_LOCK_HOURS,
  rerunLockSince,
  rerunsInProgress,
  submissionLockRow,
  submissionLockSince,
  submissionRunRequests,
  unchangedSinceRequest,
} from "./run-locks";

/**
 * Den ene veien til en ny pipelinekjøring (ADR 0192): fra «Ny oppskrift», agentkøen og oppskriftsflyten.
 * Hver kjøring blir en egen PR mot de samme filene, så det bes aldri om en ny før den forrige er tatt i
 * bruk. Det som venter imens, står trygt i databasen og tas med i neste kjøring.
 */

/** Hvor langt tilbake det sees etter kjøringer som ikke ga resultat. */
const HISTORY_DAYS = 7;

const recipeRun = ([id, requestedAt]: [string, string]): PipelineRunView => ({
  type: "recipe",
  id,
  title: loadCandidateRecipe(id)?.title ?? null,
  requestedAt,
});

const submissionRun = (view: RecipeImportView, requestedAt: string): PipelineRunView => ({
  type: "submission",
  id: view.submissionId,
  title: view.sourceTitle,
  requestedAt,
});

/**
 * Kjøringer som er bedt om, og ikke tatt i bruk ennå: oppskrifter med uendrede filer, og innsendinger som
 * er sendt til eller tatt inn av en kjøring uten å være i fil-køen på main. Kaster ved lagringsfeil.
 */
async function runsInProgress(): Promise<PipelineRunView[]> {
  const [recipes, imports] = await Promise.all([rerunsInProgress(), loadRecipeImportViews()]);
  return [
    ...[...recipes].map(recipeRun),
    ...imports.flatMap((view) => {
      if (view.state !== "taken_in" && view.state !== "waiting_for_intake") return [];
      const requestedAt =
        view.runRequestedAt ?? (view.state === "taken_in" ? view.submittedAt : null);
      return requestedAt && Date.parse(requestedAt) >= Date.parse(rerunLockSince())
        ? [submissionRun(view, requestedAt)]
        : [];
    }),
  ];
}

/** Kjøringer der låsen er utløpt uten at oppskriften eller innsendingen kom videre. */
async function runsWithoutEffect(): Promise<PipelineRunView[]> {
  const since = new Date(Date.now() - HISTORY_DAYS * 24 * 3_600_000).toISOString();
  const [recipes, submissions, imports] = await Promise.all([
    unchangedSinceRequest(since),
    submissionRunRequests(since),
    loadRecipeImportViews(),
  ]);
  const expired = (requestedAt: string, lockSince: string) =>
    Date.parse(requestedAt) < Date.parse(lockSince);
  return [
    ...[...recipes]
      .filter(([, requestedAt]) => expired(requestedAt, rerunLockSince()))
      .map(recipeRun),
    ...imports.flatMap((view) => {
      const requestedAt = submissions.get(view.submissionId);
      return view.state === "waiting_for_intake" &&
        requestedAt &&
        expired(requestedAt, submissionLockSince())
        ? [submissionRun(view, requestedAt)]
        : [];
    }),
  ];
}

export interface PipelineRunTargets {
  candidateIds?: readonly string[];
  submissionIds?: readonly string[];
}

export interface PipelineRunOutcome {
  /** `already_running`: ingenting ble bestilt, fordi en annen kjøring ikke er ferdig. */
  outcome: TriggerPipelineResult["outcome"] | "already_running";
  /** Det som ikke kom med fordi en kjøring alt er bestilt. */
  alreadyRunning?: string[];
}

/** Ber om ÉN kjøring for oppskriftene og innsendingene. Kaster ved lagringsfeil før noe er bestilt. */
export async function requestPipelineRun(
  { candidateIds = [], submissionIds = [] }: PipelineRunTargets,
  reason: string,
  requestedBy: string,
): Promise<PipelineRunOutcome> {
  const targets = [...candidateIds, ...submissionIds];
  if ((await runsInProgress()).length > 0) {
    return { outcome: "already_running", alreadyRunning: targets };
  }
  // Fingeravtrykket tas FØR kjøringen bes om: det er filene slik kjøringen finner dem. Låsen tas atomisk
  // før kjøringen sendes, så en samtidig forespørsel for det samme ikke får den.
  const candidateRows = candidateIds.map((candidateId) => ({
    candidateId,
    baseline: candidateBaseline(candidateId),
  }));
  const submissionRows = submissionIds.map(submissionLockRow);
  const store = getRecipeRerunRequestStore();
  const claimed = store
    ? [
        ...(await store.claim(candidateRows, requestedBy, rerunLockSince())),
        ...(await store.claim(submissionRows, requestedBy, submissionLockSince())),
      ]
    : [...candidateRows, ...submissionRows].map(({ candidateId }) => ({ id: "", candidateId }));
  const claimedIds = new Set(claimed.map((row) => row.candidateId));
  const recipesToRun = candidateIds.filter((id) => claimedIds.has(id));
  const submissionsToRun = submissionIds.filter((id) =>
    claimedIds.has(submissionLockRow(id).candidateId),
  );
  const toRun = new Set([...recipesToRun, ...submissionsToRun]);
  const alreadyRunning = targets.filter((id) => !toRun.has(id));
  if (toRun.size === 0) return { outcome: "already_running", alreadyRunning };

  const steps = [
    ...(submissionsToRun.length > 0
      ? [
          `Kjør «pnpm pipeline intake-submissions» og deretter pipelinen for de nye innsendingene (${submissionsToRun.join(", ")}).`,
        ]
      : []),
    ...(recipesToRun.length > 0
      ? [
          `Kjør «pnpm pipeline apply-review-issues», så «pnpm pipeline apply-recipe-reviews» (beslutninger om hele oppskrifter) og «pnpm pipeline resume-held-back» (tilbakeholdte oppskrifter), og deretter pipelinen for ${recipesToRun
            .map((id) => {
              const title = loadCandidateRecipe(id)?.title;
              return title ? `«${title}» (${id})` : id;
            })
            .join(", ")}.`,
        ]
      : []),
  ];
  const result = await triggerPipelineRun(
    `${reason} ${steps.join(" ")} Alt i ÉN kjøring og ÉN PR. Finnes det alt en åpen kjørings-PR, oppdater den i stedet for å lage en ny.`,
  );
  if (result.outcome !== "sent" && store) {
    // Ingen kjøring ble sendt: slipp egne låser, ellers ville alt vært låst til de utløper.
    try {
      await store.release(claimed.map((row) => row.id));
    } catch (error) {
      console.warn(
        `[pipeline-run] kjøringslåsen ble ikke sluppet (utløper av seg selv innen ${RERUN_LOCK_HOURS} timer): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return alreadyRunning.length > 0 ? { ...result, alreadyRunning } : result;
}

export function createWebPipelineRunPort(): PipelineRunPort {
  return {
    listInProgress: runsInProgress,
    listWithoutEffect: runsWithoutEffect,
    request: (targets, reason) =>
      requestPipelineRun(targets, reason, "Agentkøen (advance_recipe_flow)"),
  };
}

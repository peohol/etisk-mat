import "server-only";
import type { PipelineRunPort, PipelineRunView, RecipeImportView } from "@etisk-mat/agent-api";
import { loadCandidateRecipe } from "@/data/recipe-review";
import { triggerPipelineRun, type TriggerPipelineResult } from "@/lib/pipeline-trigger";
import { getRecipeRerunRequestStore } from "@/lib/supabase/recipe-rerun-requests";
import { loadRecipeImportViews } from "./recipe-import-views";
import {
  candidateBaseline,
  hoursAgo,
  intakeDeadline,
  listRunRequests,
  recipeLockRows,
  recipeOrderId,
  submissionLockRow,
  type RecipeOrder,
  type RunRequest,
} from "./run-locks";

/**
 * Den ene veien til en ny pipelinekjøring (ADR 0192): fra «Ny oppskrift», agentkøen og oppskriftsflyten.
 * Hver kjøring blir en egen PR mot de samme filene, så det bes aldri om en ny før den forrige er tatt i
 * bruk. Det som venter imens, står trygt i databasen og tas med i neste kjøring.
 */

/** En kjøring som ikke er tatt i bruk så lenge etter bestillingen, regnes som mislykket. */
const RUN_LOCK_HOURS = 12;
/** Hvor langt tilbake det sees etter kjøringer som ikke ga resultat. */
const HISTORY_HOURS = 7 * 24;

/** Er tidspunktet før grensen? Databasen og koden skriver samme tid på ulik form, så tekst duger ikke. */
const isBefore = (iso: string, limitIso: string) => Date.parse(iso) < Date.parse(limitIso);

/** Alt som ble bestilt sammen. */
interface PipelineRun {
  requestedAt: string;
  targets: RunRequest[];
  inProgress: boolean;
}

interface RunState {
  imports: RecipeImportView[];
  /** Kjøringene i historikkvinduet, nyeste først. */
  runs: PipelineRun[];
}

/**
 * Kjøringene, og om de pågår. En kjøring er ferdig når minst ett av målene er tatt i bruk på main: den
 * leveres som én PR, så da er hele kjøringen merget, også når noe i den ble stående uendret. Den regnes som
 * mislykket etter 12 timer, eller når en innsending ikke er tatt inn etter to. Kaster ved lagringsfeil.
 */
async function loadRunState(): Promise<RunState> {
  const [requests, imports] = await Promise.all([
    listRunRequests(hoursAgo(HISTORY_HOURS)),
    loadRecipeImportViews(),
  ]);
  const importState = new Map(imports.map((view) => [view.submissionId, view.state]));
  const byTime = new Map<string, RunRequest[]>();
  for (const request of requests) {
    byTime.set(request.requestedAt, [...(byTime.get(request.requestedAt) ?? []), request]);
  }
  const inUse = (target: RunRequest) =>
    target.type === "recipe"
      ? candidateBaseline(target.id) !== target.baseline
      : !["waiting_for_intake", "taken_in"].includes(importState.get(target.id) ?? "");
  const intakeFailed = (target: RunRequest) =>
    target.type === "submission" &&
    importState.get(target.id) === "waiting_for_intake" &&
    isBefore(target.requestedAt, intakeDeadline());
  return {
    imports,
    runs: [...byTime].map(([requestedAt, targets]) => ({
      requestedAt,
      targets,
      inProgress:
        !isBefore(requestedAt, hoursAgo(RUN_LOCK_HOURS)) &&
        !targets.some(inUse) &&
        !targets.some(intakeFailed),
    })),
  };
}

function describeTarget(target: RunRequest, imports: RecipeImportView[]): PipelineRunView {
  const title =
    target.type === "recipe"
      ? loadCandidateRecipe(target.id)?.title
      : imports.find((view) => view.submissionId === target.id)?.sourceTitle;
  return {
    type: target.type,
    id: target.id,
    title: title ?? null,
    requestedAt: target.requestedAt,
  };
}

function runsInProgress({ runs, imports }: RunState): PipelineRunView[] {
  const active = runs.filter((run) => run.inProgress);
  if (active.length > 0) {
    return active.flatMap((run) => run.targets.map((target) => describeTarget(target, imports)));
  }
  // En kjøring startet uten bestilling herfra (for hånd) kjennes bare på at den har tatt inn innsendinger.
  // Er det bestilt en kjøring etterpå, er innsendingen blitt liggende, og holder ikke andre igjen.
  return imports
    .filter(
      (view) =>
        view.state === "taken_in" &&
        !isBefore(view.submittedAt, hoursAgo(RUN_LOCK_HOURS)) &&
        !runs.some((run) => !isBefore(run.requestedAt, view.submittedAt)),
    )
    .map((view) => ({
      type: "submission",
      id: view.submissionId,
      title: view.sourceTitle,
      requestedAt: view.submittedAt,
    }));
}

/**
 * Oppskrifter med en pågående kjøring (ADR 0181), med når den ble bedt om. Kjøringen lager problemlista på
 * nytt, så en løsning lagret imens ville verken blitt tatt med eller fanget opp etterpå. Kaster ved
 * lagringsfeil.
 */
export async function rerunsInProgress(): Promise<Map<string, string>> {
  return new Map(
    runsInProgress(await loadRunState())
      .filter((run) => run.type === "recipe")
      .map((run) => [run.id, run.requestedAt]),
  );
}

/** Tidligere bestillinger av en oppskrift i historikkvinduet. */
export interface RecipeRunHistory {
  lastRequestedAt: string;
  count: number;
  /** Filene er like som ved siste bestilling. */
  unchanged: boolean;
}

export async function recipeRunHistory(): Promise<Map<string, RecipeRunHistory>> {
  const history = new Map<string, RecipeRunHistory>();
  for (const request of await listRunRequests(hoursAgo(HISTORY_HOURS))) {
    if (request.type !== "recipe") continue;
    const seen = history.get(request.id);
    if (seen) seen.count += 1;
    else {
      history.set(request.id, {
        lastRequestedAt: request.requestedAt,
        count: 1,
        unchanged: candidateBaseline(request.id) === request.baseline,
      });
    }
  }
  return history;
}

/** Innsendinger som er bestilt, men fortsatt venter etter at kjøringen er ferdig eller feilet. */
function submissionsLeftBehind({ runs, imports }: RunState): PipelineRunView[] {
  return imports.flatMap((view) => {
    if (view.state !== "waiting_for_intake") return [];
    const run = runs.find((item) =>
      item.targets.some(
        (target) => target.type === "submission" && target.id === view.submissionId,
      ),
    );
    return run && !run.inProgress
      ? [
          {
            type: "submission" as const,
            id: view.submissionId,
            title: view.sourceTitle,
            requestedAt: run.requestedAt,
          },
        ]
      : [];
  });
}

export interface PipelineRunTargets {
  candidateIds?: readonly string[];
  /** Oppskrifter som skal leses på nytt fra kilden (ADR 20261226-n31x). */
  refetchIds?: readonly string[];
  /** Les dem på nytt også når kildesiden er uendret (#862). */
  rereadUnchanged?: boolean;
  /** Oppskrifter som bare skal få nye steg, uten ny skåring (ADR 20261229-st09). */
  stepsOnlyIds?: readonly string[];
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
  {
    candidateIds: rerunIds = [],
    refetchIds = [],
    rereadUnchanged = false,
    stepsOnlyIds = [],
    submissionIds = [],
  }: PipelineRunTargets,
  reason: string,
  requestedBy: string,
): Promise<PipelineRunOutcome> {
  const orders = new Map<string, RecipeOrder>([
    ...stepsOnlyIds.map((id) => [id, "steps"] as const),
    ...refetchIds.map((id) => [id, rereadUnchanged ? "reread" : "refetch"] as const),
  ]);
  const candidateIds = [...new Set([...rerunIds, ...orders.keys()])];
  const targets = [...candidateIds, ...submissionIds];
  const state = await loadRunState();
  if (runsInProgress(state).length > 0) {
    return { outcome: "already_running", alreadyRunning: targets };
  }
  // Fingeravtrykket tas FØR kjøringen bes om: det er filene slik kjøringen finner dem. Alle låsene tas i ett,
  // så en samtidig forespørsel for det samme ikke får dem. Radene vi har sett, er fra ferdige kjøringer; en
  // rad som er kommet til etterpå, er nyere og blir stående.
  const rows = [
    ...candidateIds.flatMap((id) => recipeLockRows(id, orders.get(id))),
    ...submissionIds.map(submissionLockRow),
  ];
  const store = getRecipeRerunRequestStore();
  const claimed = store
    ? await store.claim(rows, requestedBy, state.runs[0]?.requestedAt ?? hoursAgo(HISTORY_HOURS))
    : rows.map(({ candidateId }) => ({ id: "", candidateId }));
  const claimedIds = new Set(claimed.map((row) => row.candidateId));
  const recipesToRun = candidateIds.filter((id) => claimedIds.has(id));
  const submissionsToRun = submissionIds.filter((id) =>
    claimedIds.has(submissionLockRow(id).candidateId),
  );
  const toRun = new Set([...recipesToRun, ...submissionsToRun]);
  const alreadyRunning = targets.filter((id) => !toRun.has(id));
  const releaseLocks = async (released: typeof claimed) => {
    try {
      await store?.release(released.map((row) => row.id));
    } catch (error) {
      console.warn(
        `[pipeline-run] kjøringslåsen ble ikke sluppet (utløper av seg selv innen ${RUN_LOCK_HOURS} timer): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  // Tok en samtidig bestilling oppskriften, skal den ikke få med seg det vi bestilte.
  const lost = new Set(
    alreadyRunning.flatMap((id) => {
      const order = orders.get(id);
      return order ? [recipeOrderId(id, order)] : [];
    }),
  );
  await releaseLocks(claimed.filter((row) => lost.has(row.candidateId)));
  if (toRun.size === 0) return { outcome: "already_running", alreadyRunning };

  const steps = [
    ...(submissionsToRun.length > 0
      ? [
          `Kjør «pnpm pipeline intake-submissions» og deretter pipelinen for de nye innsendingene (${submissionsToRun.join(", ")}).`,
        ]
      : []),
    ...(recipesToRun.some((id) => refetchIds.includes(id))
      ? [
          "Kjør først «pnpm pipeline refetch-ordered» (henter kildesiden på nytt for det som er bestilt).",
        ]
      : []),
    ...(recipesToRun.length > 0
      ? [
          `Kjør «pnpm pipeline apply-review-issues», så «pnpm pipeline apply-recipe-reviews» (beslutninger om hele oppskrifter) og «pnpm pipeline resume-held-back» (tilbakeholdte oppskrifter) og «pnpm pipeline rerun-ordered» (rettet i koden, eller bare nye steg), og deretter pipelinen for ${recipesToRun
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
  // Ingen kjøring ble sendt: slipp egne låser, ellers ville alt vært låst til de utløper.
  if (result.outcome !== "sent") await releaseLocks(claimed);
  return alreadyRunning.length > 0 ? { ...result, alreadyRunning } : result;
}

export function createWebPipelineRunPort(): PipelineRunPort {
  return {
    listInProgress: async () => runsInProgress(await loadRunState()),
    listSubmissionsLeftBehind: async () => submissionsLeftBehind(await loadRunState()),
    request: (targets, reason) =>
      requestPipelineRun(targets, reason, "Agentkøen (advance_recipe_flow)"),
  };
}

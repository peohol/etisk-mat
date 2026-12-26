import { createHash } from "node:crypto";
import { z } from "zod";
import type { AgentTask } from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import { isBorrowedWeightReview } from "./borrowedWeight";
import { NEW_INGREDIENT_REVIEW_DETAIL } from "./newIngredients";
import type { AgentApiPorts, Caller } from "./ports";
import {
  IMPORT_FOLLOW_UP_AFTER_MINUTES,
  isImportStuck,
  needsImportRun,
  type RecipeImportView,
} from "./recipeImports";
import {
  CandidateScope,
  inScope,
  type AwaitingRerun,
  type HeldBackRecipe,
  type RecipeIssuePort,
} from "./recipeIssues";
import { listAllTasks, type TaskHelpers } from "./taskHold";

/**
 * Oppskriftsflyten (ADR 20261226-d56f): leddene mellom kjøringene, i fast rekkefølge i ett kall.
 *
 * Handlingen gjør ingenting koordinatoren ikke alt kan: den kaller de samme handlingene
 * (`enqueue_*_tasks`) og ber om høyst én kjøring. Den avgjør, kontrollerer og publiserer aldri noe, og en
 * oppskrift med en oppgave som ikke er ferdig (også blokkerte, som venter på et svar), sendes ikke videre.
 * Den kan derfor kalles når som helst, av hvem som helst med rollen, og flere ganger.
 */

/** En kjøring som er bedt om, for en oppskrift eller en innsending. */
export interface PipelineRunView {
  type: "recipe" | "submission";
  id: string;
  title: string | null;
  requestedAt: string;
}

export interface PipelineRunPort {
  /** Kjøringer som ikke er tatt i bruk ennå (kjørings-PR-en er ikke merget og rullet ut). */
  listInProgress(): Promise<PipelineRunView[]>;
  /** Innsendinger som er bestilt, men fortsatt venter etter at kjøringen er ferdig eller feilet. */
  listSubmissionsLeftBehind(): Promise<PipelineRunView[]>;
  /** Ber om ÉN kjøring for alt sammen. Bestiller ingenting mens en annen kjøring pågår. */
  request(
    targets: { candidateIds: string[]; submissionIds: string[] },
    reason: string,
  ): Promise<{
    outcome: "sent" | "skipped" | "failed" | "already_running";
    alreadyRunning?: string[];
  }>;
}

/** Så lenge holder en oppgave ingen har rørt, noe tilbake: en ingrediens oppskriften bruker, eller arbeid i gang. */
export const ROUND_QUIET_HOURS = 3;
/** En kjøring som ikke er tatt i bruk etter så lang tid, må noen se på. */
export const RUN_OVERDUE_HOURS = 3;
/** Høyeste antall oppgaver per ledd og kall (taket handlingene selv har). */
const STEP_LIMIT = 100;

/**
 * Leddene som legger oppgaver i køen, i rekkefølge, med det hvert ledd avgrenses til. `perRecipe`: leddet
 * tar imot en avgrensning til bestemte oppskrifter; de andre gjelder ingredienser, som er felles. En oppskrift som bare
 * venter på ingrediensdata, skal få dataene, ikke vurderes for forkasting, så den tas ikke med til slutt.
 */
const QUEUE_STEPS = [
  { step: "enqueue_new_ingredient_tasks", perRecipe: false, input: {} },
  { step: "enqueue_gap_tasks", perRecipe: false, input: {} },
  { step: "enqueue_recipe_issue_tasks", perRecipe: true, input: {} },
  { step: "enqueue_recipe_decision_tasks", perRecipe: true, input: { statuses: ["needs_review"] } },
] as const;
type Scope = z.infer<typeof CandidateScope>;
type QueueStep = (typeof QUEUE_STEPS)[number]["step"];

interface StepResult {
  created: number;
  /** Blokkerte oppgaver som er åpnet igjen fordi det de ventet på, er på plass. */
  reopened?: number;
  /** Oppgaver som er avbrutt fordi hullet eller problemet er borte. */
  cancelled?: number;
  /** Det som ikke rakk å bli med i dette kallet. */
  remaining?: number;
  /** Hvorfor leddet ikke ble ferdig. */
  failed?: string;
  /** Nye ingredienser som ikke kunne overføres fordi de krasjer med en som finnes. */
  conflicts?: string[];
}

type CallAction = (
  name: string,
  ports: AgentApiPorts,
  caller: Caller,
  input: Record<string, unknown>,
) => Promise<ActionResult>;

const hoursSince = (iso: string, now: Date) => (now.getTime() - Date.parse(iso)) / 3_600_000;

/** Vurderingen av en ny ingrediens, eller kontrollen av den. */
const isNewIngredientTask = (task: AgentTask) =>
  task.kind === "review_ingredient" || task.subjectDetail === NEW_INGREDIENT_REVIEW_DETAIL;

/** Er oppgaven rørt nylig, og ikke blokkert? */
const isFresh = (task: AgentTask, now: Date) =>
  task.status !== "blocked" && hoursSince(task.updatedAt, now) < ROUND_QUIET_HOURS;

/** Gjelder oppgaven denne ingrediensen? Et nytt utkast har databasens id på oppgaven, og fil-id-en i payload. */
const isAboutIngredient = (task: AgentTask, ingredientId: string) =>
  task.subjectType === "ingredient" &&
  (task.subjectId === ingredientId || task.payload.fixtureId === ingredientId);

/**
 * Venter oppskriften på en egen oppgave? Det er en oppgave om oppskriften selv (også en blokkert), eller en
 * fersk oppgave om næring eller en ny ingrediens den bruker. Pris, klima og dyrevelferd leses direkte fra
 * databasen og holder ingen oppskrift tilbake. Det gjør heller ikke en lånt vekt: en oppskrift som mangler
 * vekten, har en egen oppgave om det, og for de andre endrer lånet ingenting. Oppgaver om andre oppskrifter
 * teller aldri.
 */
function waitsForOwnTask(recipe: AwaitingRerun, tasks: readonly AgentTask[], now: Date): boolean {
  return tasks.some((task) =>
    task.subjectType === "candidate"
      ? task.subjectId === recipe.candidateId
      : isFresh(task, now) &&
        (isNewIngredientTask(task) || task.subjectDetail.startsWith("nutrition")) &&
        recipe.ingredientIds.some((id) => isAboutIngredient(task, id)),
  );
}

/**
 * Ville kjøringen ødelagt arbeid noen er midt i? Den låser alle oppskrifter med lagrede løsninger, så et
 * forslag som er under arbeid eller til kontroll på en av dem, måtte gjøres om. En ledig oppgave hindrer ingenting.
 */
const isWorkInProgress = (task: AgentTask, locked: ReadonlySet<string>, now: Date) =>
  task.subjectType === "candidate" &&
  locked.has(task.subjectId) &&
  (task.status === "claimed" || task.kind === "quality_check") &&
  isFresh(task, now);

/**
 * Er noen i gang med, eller klar til å ta, det oppskriften mangler? Blokkerte oppgaver teller ikke, og heller
 * ikke oppgaver om noe annet ved ingrediensen, som pris. Vekt til en vurdert ingrediens kan bare komme fra et
 * lån som venter på kontroll (ADR 0184 pkt. 15).
 */
function isBeingFilled(recipe: HeldBackRecipe, tasks: readonly AgentTask[]): boolean {
  return tasks.some((task) => {
    if (task.status === "blocked") return false;
    return recipe.missing.some(
      ({ ingredientId, lacks }) =>
        isAboutIngredient(task, ingredientId) &&
        (isNewIngredientTask(task) ||
          (lacks === "nutrition"
            ? task.subjectDetail.startsWith("nutrition")
            : isBorrowedWeightReview(task))),
    );
  });
}

/** Antall per type, for eksempel `fill_gap: nutrition`. Interne id-er på oppskrifter utelates. */
function countByType(tasks: readonly AgentTask[]) {
  const counts: Record<string, number> = {};
  for (const task of tasks) {
    const reviewWith = task.payload.reviewWith;
    const detail =
      task.subjectType === "ingredient"
        ? task.subjectDetail
        : typeof reviewWith === "string"
          ? reviewWith
          : "";
    const key = detail ? `${task.kind}: ${detail}` : task.kind;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Endres når oppgavene som venter, endres. Samme verdi = ingenting nytt å melde fra om. */
function fingerprint(tasks: readonly AgentTask[]): string {
  const parts = tasks.map((task) => `${task.id}:${task.status}`).sort();
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
}

/**
 * Oppgavene som venter, delt i arbeid og kontroll. Oppfølging av innsendinger er utelatt: det gjør
 * flyten selv. En reservert oppgave er i arbeid og teller ikke som ventende.
 */
function describeWaiting(tasks: readonly AgentTask[]) {
  const relevant = tasks.filter((task) => task.kind !== "import_recipe");
  const pending = relevant.filter((task) => task.status === "pending");
  const work = pending.filter((task) => task.kind !== "quality_check");
  const review = pending.filter((task) => task.kind === "quality_check");
  const blocked = relevant.filter((task) => task.status === "blocked");
  const inWork = relevant.filter((task) => task.status === "claimed");
  return {
    work: countByType(work),
    review: countByType(review),
    /** Alt arbeid er gjort, og bare kontrollen gjenstår. */
    onlyReviewLeft: review.length > 0 && work.length === 0 && inWork.length === 0,
    inWork: inWork.length,
    blocked: blocked.map((task) => ({
      taskId: task.id,
      kind: task.kind,
      subject: task.payload.name ?? task.payload.recipeTitle ?? task.subjectId,
      ...(task.subjectType === "ingredient" ? { subjectDetail: task.subjectDetail } : {}),
      reason: task.blockedReason,
      note: task.lastNote?.slice(0, 200) ?? null,
    })),
    fingerprint: fingerprint([...pending, ...blocked]),
  };
}

export function recipeFlowActions(
  { ok, fail }: TaskHelpers,
  callAction: CallAction,
  clock: () => Date = () => new Date(),
): ActionDefinition[] {
  /** Ett ledd. En feil i ett ledd stopper ikke de andre, men vises i svaret. */
  async function runStep(
    { step, perRecipe, input }: (typeof QUEUE_STEPS)[number],
    scope: Scope,
    ports: AgentApiPorts,
    caller: Caller,
  ): Promise<StepResult> {
    try {
      const result = await callAction(step, ports, caller, {
        limit: STEP_LIMIT,
        ...input,
        ...(perRecipe && scope ? { candidateIds: scope } : {}),
      });
      if (!result.ok) return { created: 0, failed: result.message };
      const data = result.data as {
        created: number;
        reopened?: number;
        cancelled?: number;
        remaining?: number;
        fromPipeline?: { conflicts: string[]; remaining: number };
      };
      const remaining = (data.remaining ?? 0) + (data.fromPipeline?.remaining ?? 0);
      const conflicts = data.fromPipeline?.conflicts ?? [];
      return {
        created: data.created,
        ...(data.reopened ? { reopened: data.reopened } : {}),
        ...(data.cancelled ? { cancelled: data.cancelled } : {}),
        ...(remaining > 0 ? { remaining } : {}),
        ...(conflicts.length > 0 ? { conflicts } : {}),
      };
    } catch (error) {
      return { created: 0, failed: error instanceof Error ? error.message : "Ukjent feil." };
    }
  }

  async function nextRun(
    runs: PipelineRunPort,
    issues: RecipeIssuePort,
    imports: RecipeImportView[],
    tasks: AgentTask[],
    scope: Scope,
    now: Date,
  ) {
    const [inProgress, allLeftBehind, overview] = await Promise.all([
      runs.listInProgress(),
      runs.listSubmissionsLeftBehind(),
      issues.rerunOverview(),
    ]);
    const awaiting = overview.awaiting.filter((item) => inScope(item.candidateId, scope));
    const heldBack = overview.heldBack.filter((item) => inScope(item.candidateId, scope));
    const leftBehind = scope ? [] : allLeftBehind;
    // En kjøring tar alltid med alt som er klart. Er noe utenfor avgrensningen klart, må noen med fullmakt
    // til det bestille en vanlig kjøring først.
    const outsideScope = scope
      ? [
          ...overview.awaiting
            .filter((item) => !inScope(item.candidateId, scope))
            .map((item) => item.recipeTitle ?? item.candidateId),
          ...imports
            .filter((view) => view.state === "waiting_for_intake")
            .map((view) => view.sourceTitle ?? view.submissionId),
        ]
      : [];
    // Ga forrige kjøring ingenting, hjelper det neppe å bestille den samme igjen: det må noen se på.
    const leftBehindIds = new Set(leftBehind.map((run) => run.id));
    const withoutEffect: PipelineRunView[] = [
      ...awaiting.flatMap((item) =>
        item.triedAt
          ? [
              {
                type: "recipe" as const,
                id: item.candidateId,
                title: item.recipeTitle,
                requestedAt: item.triedAt,
              },
            ]
          : [],
      ),
      ...leftBehind,
    ];
    const submissions = imports.filter(
      (view) => !scope && needsImportRun(view, now) && !leftBehindIds.has(view.submissionId),
    );
    const untried = awaiting.filter((item) => !item.triedAt);
    const waitingForTasks = untried.filter((item) => waitsForOwnTask(item, tasks, now));
    const recipes = untried.filter((item) => !waitingForTasks.includes(item));
    const locked = new Set(awaiting.map((item) => item.candidateId));
    const workInProgress = tasks.some((task) => isWorkInProgress(task, locked, now));
    const titles = (items: Array<{ recipeTitle: string | null; candidateId: string }>) =>
      items.map((item) => item.recipeTitle ?? item.candidateId);
    const base = {
      ready: [
        ...submissions.map((view) => view.sourceTitle ?? view.submissionId),
        ...titles(recipes),
      ],
      waitingForTasks: titles(waitingForTasks),
      ...(scope ? { outsideScope } : {}),
      inProgress,
    };
    const attention = [
      ...inProgress
        .filter((run) => hoursSince(run.requestedAt, now) >= RUN_OVERDUE_HOURS)
        .map((run) => ({ reason: "run_overdue" as const, ...run })),
      ...heldBack
        .filter((recipe) => !isBeingFilled(recipe, tasks))
        .map(({ candidateId, recipeTitle, missing }) => ({
          reason: "held_back" as const,
          type: "recipe" as const,
          id: candidateId,
          title: recipeTitle,
          missing,
        })),
      ...withoutEffect.map((run) => ({ reason: "run_without_effect" as const, ...run })),
    ];

    if (inProgress.length > 0) return { run: { outcome: "run_in_progress", ...base }, attention };
    if (base.ready.length === 0) return { run: { outcome: "nothing_to_run", ...base }, attention };
    if (submissions.length === 0 && workInProgress) {
      return { run: { outcome: "waiting_for_round", ...base }, attention };
    }
    if (outsideScope.length > 0) return { run: { outcome: "outside_scope", ...base }, attention };
    const result = await runs.request(
      {
        // Kjøringen tar i bruk alle lagrede løsninger, også på oppskrifter med oppgaver igjen. Derfor låses
        // alle, så ingen lagrer noe på dem imens. En slik oppskrift utløser bare ikke en kjøring alene.
        candidateIds: awaiting.map((item) => item.candidateId),
        submissionIds: submissions.map((view) => view.submissionId),
      },
      `Oppskriftsflyten: ${submissions.length} ny(e) innsending(er) som har ventet i minst ${IMPORT_FOLLOW_UP_AFTER_MINUTES} minutter, og ${recipes.length} oppskrift(er) som er klare for en ny kjøring.`,
    );
    return { run: { ...base, outcome: result.outcome }, attention };
  }

  const input = z.object({ candidateIds: CandidateScope }).strict();
  const advance: ActionDefinition<typeof input> = {
    name: "advance_recipe_flow",
    description:
      "Før oppskriftene videre etter en kjøring (kun koordinator): legger nye ingredienser, datahull, oppskriftsproblemer og oppskrifter til vurdering i køen, og ber om HØYST ÉN ny kjøring når minst én oppskrift er klar og ingen annen kjøring pågår. En oppskrift venter bare på sine egne oppgaver og ingrediensene den bruker. Kall den når en runde er ferdig, eller fast hver time; den er idempotent og tar aldri en beslutning, kontrollerer eller publiserer noe. candidateIds avgrenser til disse oppskriftene: bare de får oppskriftsoppgaver (oppgaver om ingredienser er felles). En kjøring tar alltid med alt som er klart, så er noe annet klart (run.outsideScope), bestilles ingenting (outside_scope). callAgain: kall den igjen med en gang, alt rakk ikke å bli med. run.outcome: sent, run_in_progress, waiting_for_round (noen er midt i arbeid eller kontroll på en oppskrift kjøringen ville låst), nothing_to_run (ingen oppskrift er klar; de i waitingForTasks venter på egne oppgaver), outside_scope, skipped/failed. waiting viser oppgaver som venter på arbeid og på kontroll (onlyReviewLeft: bare kontrollen gjenstår), og hva som er blokkert og hvorfor; samme waiting.fingerprint som sist betyr at ingenting er nytt. attention er det som står fast og må følges opp av et menneske eller koordinatoren.",
    roles: ["koordinator"],
    input,
    handler: async (ports, caller, { candidateIds: scope }) => {
      const { pipelineRuns, recipeIssues, recipeImports } = ports;
      if (!pipelineRuns || !recipeIssues || !recipeImports) {
        return fail("unavailable", "Oppskriftsflyten er ikke tilgjengelig her.");
      }
      const now = clock();
      const steps: Partial<Record<QueueStep, StepResult>> = {};
      for (const step of QUEUE_STEPS) {
        const result = await runStep(step, scope, ports, caller);
        steps[step.step] = result;
        // Rakk ikke leddet alt (overføringen har en tidsgrense), er bildet ufullstendig: ta resten i et nytt
        // kall før noe annet avgjøres.
        if (result.remaining) return ok({ callAgain: true, steps });
      }

      const [allTasks, imports] = await Promise.all([
        listAllTasks(ports, { statuses: ["pending", "claimed", "blocked"] }),
        recipeImports.list(),
      ]);
      const tasks = allTasks.filter(
        (task) => task.subjectType !== "candidate" || inScope(task.subjectId, scope),
      );
      const { run, attention } = await nextRun(
        pipelineRuns,
        recipeIssues,
        imports,
        tasks,
        scope,
        now,
      );
      return ok({
        steps,
        run,
        waiting: describeWaiting(tasks),
        attention: [
          ...attention,
          ...imports
            .filter((view) => view.state === "external_source" || isImportStuck(view, now))
            .map((view) => ({
              reason:
                view.state === "external_source"
                  ? ("source_not_approved" as const)
                  : ("import_stuck" as const),
              type: "submission" as const,
              id: view.submissionId,
              title: view.sourceTitle,
            })),
          ...Object.entries(steps).flatMap(([step, result]) => [
            ...(result.failed
              ? [{ reason: "step_failed" as const, step, message: result.failed }]
              : []),
            ...(result.conflicts
              ? [{ reason: "ingredient_conflict" as const, step, ingredients: result.conflicts }]
              : []),
          ]),
        ],
      });
    },
  };

  return [advance] as unknown as ActionDefinition[];
}

import { z } from "zod";
import type { ActionDefinition, ActionResult } from "./actions";
import type { AgentApiPorts, EnqueueInput } from "./ports";
import { createTaskHolder, isActionResult, type TaskHelpers } from "./taskHold";

/**
 * Nye oppskrifter fra admin som agentoppgave (ADR 0188, adminavvikling trinn E).
 *
 * Når redaktøren limer inn en oppskrift, lagres innsendingen, utføreren varsles som før, og det
 * opprettes en `import_recipe`-oppgave i agentkøen. Utføreren er den som kjører importen
 * (fil-pipelinens KI-steg), så ingen innsending blir liggende om ingen agent er i arbeid. Oppgaven er
 * oppfølgingen: en agent sjekker om oppskriften er kommet inn i pipelinen, ber om én ny kjøring hvis
 * varselet ikke virket, og sier fra når en innsending står fast. Når oppskriften står til vurdering,
 * tar trinn C og D over.
 */

/** Hvor innsendingen er nå, avledet av innsendingen og fil-køen på main. */
export type RecipeImportState =
  /** Ikke tatt inn av utføreren ennå. */
  | "waiting_for_intake"
  /** Lenker til en kilde som ikke er godkjent; utføreren tar den ikke inn (prinsipp 2). Trenger redaktøren. */
  | "external_source"
  /** Tatt inn av en kjøring, men kjørings-PR-en er ikke merget ennå. */
  | "taken_in"
  /** Finnes som kandidat i pipelinen. */
  | "in_pipeline"
  /** Avsluttet før behandling: forkastet av redaktøren, eller lenken pekte til en kjent oppskrift. */
  | "discarded";

export interface RecipeImportView {
  submissionId: string;
  sourceTitle: string | null;
  submittedAt: string;
  state: RecipeImportState;
  candidate: { candidateId: string; status: string; recipeTitle: string | null } | null;
  /** Siste gang en kjøring ble bedt om for innsendingen (innenfor låsevinduet), eller `null`. */
  runRequestedAt: string | null;
}

export interface RecipeImportPort {
  list(): Promise<RecipeImportView[]>;
  get(submissionId: string): Promise<RecipeImportView | null>;
  /**
   * Ber utføreren om ÉN kjøring som tar inn innsendingene (best-effort). Hver innsending låses en stund,
   * så gjentatte kall ikke starter flere kjøringer.
   */
  requestRun(
    submissionIds: string[],
    reason: string,
  ): Promise<{
    outcome: "sent" | "skipped" | "failed" | "already_running";
    alreadyRunning?: string[];
  }>;
}

const SUBJECT_DETAIL = "import";

/** Oppfølgingsoppgaven for én innsending; samme form fra admin og fra `enqueue_recipe_import_tasks`. */
export function importFollowUpTask(
  submission: { submissionId: string; sourceTitle: string | null },
  createdBy: string,
): EnqueueInput {
  return {
    kind: "import_recipe",
    subjectType: "submission",
    subjectId: submission.submissionId,
    subjectDetail: SUBJECT_DETAIL,
    payload: { sourceTitle: submission.sourceTitle },
    priority: 0,
    createdBy,
  };
}
/** En innsending som ikke er tatt inn etter så lang tid, får en ny kjøring. */
export const IMPORT_FOLLOW_UP_AFTER_MINUTES = 30;
/** En innsending som ikke er i pipelinen etter så lang tid, står fast og trenger et menneske. */
export const IMPORT_STUCK_AFTER_HOURS = 24;

const UNRESOLVED: readonly RecipeImportState[] = [
  "waiting_for_intake",
  "external_source",
  "taken_in",
];

function minutesSince(iso: string, now: Date): number {
  return (now.getTime() - new Date(iso).getTime()) / 60_000;
}

/** Trenger innsendingen en ny kjøring nå? Ikke tatt inn, gammel nok, og ingen kjøring bedt om nylig. */
export function needsImportRun(view: RecipeImportView, now: Date): boolean {
  return (
    view.state === "waiting_for_intake" &&
    view.runRequestedAt === null &&
    minutesSince(view.submittedAt, now) >= IMPORT_FOLLOW_UP_AFTER_MINUTES
  );
}

export function isImportStuck(view: RecipeImportView, now: Date): boolean {
  return (
    UNRESOLVED.includes(view.state) &&
    minutesSince(view.submittedAt, now) >= IMPORT_STUCK_AFTER_HOURS * 60
  );
}

export function recipeImportActions(
  helpers: TaskHelpers,
  clock: () => Date = () => new Date(),
): ActionDefinition[] {
  const { ok, fail } = helpers;
  const holdTask = createTaskHolder(helpers);
  const portOrFail = (ports: AgentApiPorts): RecipeImportPort | ActionResult =>
    ports.recipeImports ??
    fail("unavailable", "Nye oppskrifter fra admin er ikke tilgjengelig her.");

  const describe = (view: RecipeImportView, now: Date) => ({
    ...view,
    needsRun: needsImportRun(view, now),
    stuck: isImportStuck(view, now),
  });

  const listInput = z.object({ includeResolved: z.boolean().default(false) }).strict();
  const list: ActionDefinition<typeof listInput> = {
    name: "list_recipe_imports",
    description:
      "Oppskrifter redaktøren har limt inn, og hvor de er: waiting_for_intake (ikke tatt inn), external_source (lenke til en kilde som ikke er godkjent; trenger redaktøren), taken_in (kjørings-PR ikke merget), in_pipeline (kandidat finnes; trinn C/D tar over) eller discarded. needsRun og stuck viser hva som må følges opp.",
    roles: ["les", "kunnskap", "kontroll", "koordinator"],
    input: listInput,
    handler: async (ports, _caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const now = clock();
      const views = await port.list();
      return ok({
        imports: views
          .filter((view) => input.includeResolved || UNRESOLVED.includes(view.state))
          .map((view) => describe(view, now)),
      });
    },
  };

  const enqueueInput = z.object({}).strict();
  const enqueue: ActionDefinition<typeof enqueueInput> = {
    name: "enqueue_recipe_import_tasks",
    description:
      "Legg en import_recipe-oppfølging i køen for hver innsending som ikke er kommet inn i pipelinen ennå (kun koordinator). Idempotent. Nye innsendinger får oppgaven automatisk; dette er for runder og innsendinger fra før.",
    roles: ["koordinator"],
    input: enqueueInput,
    handler: async (ports, caller) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const open = (await port.list()).filter((view) => UNRESOLVED.includes(view.state));
      let created = 0;
      for (const view of open) {
        const result = await ports.queue.enqueue(importFollowUpTask(view, caller.label));
        if (result.created) created += 1;
      }
      return ok({ unresolved: open.length, created, alreadyQueued: open.length - created });
    },
  };

  const followInput = z
    .object({ taskId: z.string().uuid(), claimToken: z.string().uuid() })
    .strict();
  const follow: ActionDefinition<typeof followInput> = {
    name: "follow_up_import",
    description:
      "Følg opp en import_recipe-oppgave du har reservert. Koden ser hvor innsendingen er og gjør det som trengs: er den i pipelinen (eller forkastet), leveres oppgaven. Er den ikke tatt inn etter 30 minutter, bes utføreren om én ny kjøring (låst i to timer), og oppgaven leveres; neste runde legger den inn igjen hvis den fortsatt venter. Lenker den til en kilde som ikke er godkjent, eller står den fast i over et døgn, gis oppgaven fra seg som blokkert med forklaring, så koordinatoren kan spørre redaksjonen (raise_clarification). Du trenger ikke vurdere selve oppskriften; det gjør trinn C og D.",
    roles: ["kunnskap", "koordinator"],
    input: followInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) => candidate.kind === "import_recipe" && candidate.subjectType === "submission",
        "Dette er ikke en import_recipe-oppgave.",
      );
      if (isActionResult(task)) return task;
      const view = await port.get(task.subjectId);
      const now = clock();
      const complete = async (summary: string, outcome: Record<string, unknown>) => {
        const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
          summary,
          attempts: [],
          references: [],
          import: outcome,
        });
        return ok({ ...outcome, completed: completed.ok });
      };
      const block = async (note: string, outcome: Record<string, unknown>) => {
        const released = await ports.queue.release(
          caller.keyId,
          input.taskId,
          input.claimToken,
          "blocked",
          note,
        );
        return ok({ ...outcome, blocked: released.ok, note });
      };

      if (!view) {
        return complete("Innsendingen finnes ikke lenger.", { state: "missing" });
      }
      if (view.state === "in_pipeline") {
        return complete(
          `I pipelinen som ${view.candidate?.candidateId ?? "kandidat"} (status ${view.candidate?.status ?? "ukjent"}); trinn C og D tar over.`,
          { state: view.state, candidate: view.candidate },
        );
      }
      if (view.state === "discarded") {
        return complete(
          "Avsluttet før behandling: forkastet, eller lenken pekte til en oppskrift vi alt har.",
          { state: view.state },
        );
      }
      if (view.state === "external_source") {
        return block(
          "Innsendingen lenker til en kilde som ikke er godkjent for oppskrifter, så den tas ikke inn som eget bidrag (prinsipp 2). Redaktøren må fjerne URL-en hvis det er eget bidrag, eller kilden må godkjennes.",
          { state: view.state },
        );
      }
      if (isImportStuck(view, now)) {
        return block(
          `Innsendingen er ikke kommet inn i pipelinen etter mer enn ${IMPORT_STUCK_AFTER_HOURS} timer (${view.state}). Sjekk utførerens kjøringer og kjørings-PR-en.`,
          { state: view.state, stuck: true },
        );
      }
      if (needsImportRun(view, now)) {
        const run = await port.requestRun(
          [view.submissionId],
          `Oppfølging fra agentkøen: innsendingen er ikke tatt inn etter ${IMPORT_FOLLOW_UP_AFTER_MINUTES} minutter.`,
        );
        return complete(`Venter på inntak; ny kjøring: ${run.outcome}.`, {
          state: view.state,
          runRequested: run.outcome,
        });
      }
      return complete("Venter på inntak eller merge av kjørings-PR-en; ingenting å gjøre ennå.", {
        state: view.state,
        runRequested: null,
      });
    },
  };

  return [list, enqueue, follow] as unknown as ActionDefinition[];
}

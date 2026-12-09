import { z } from "zod";
import {
  AgentTaskKind,
  applicableClarificationRules,
  clarificationAnswerText,
  clarificationScopeMatches,
  ClarificationOptions,
  ClarificationScope,
  ClarificationStatus,
  IngredientGapDimension,
  type AgentTask,
  type Clarification,
  type ClarificationTarget,
  type Ingredient,
} from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import type { AgentApiPorts, Caller, QueueOutcome } from "./ports";

/**
 * Avklaringskøen, del 1 (ADR 0177 pkt. 4). Blokkerte oppgaver venter på et svar: en agent ga den fra
 * seg (`needs_clarification`), den brukte opp forsøkene (`max_attempts`), eller kontrolløren underkjente
 * en fylling og ba om avklaring før et nytt forsøk (`rejected_by_review`). Koordinatoren lister dem og
 * setter dem ledige igjen med et svar, som følger med oppgaven i `payload.clarifications`.
 */

/**
 * Del 2 (ADR 0181): spørsmål som krever repo-eiers faglige/normative vurdering, med svarvalg og et
 * avgrenset virkeområde. Et avgjort spørsmål er en gjeldende regel; agentene får reglene som treffer, med
 * i oppgaver (`get_task`, `claim_task`) og ingrediensoppslag (`get_ingredient`).
 */
export type ClarificationRejection =
  "forbidden" | "not_found" | "not_open" | "invalid_answer" | "invalid_option" | "unknown_task";

export type ClarificationOutcome<T> =
  { ok: true; value: T } | { ok: false; code: ClarificationRejection };

export interface RaiseClarificationInput {
  title: string;
  question: string;
  background: string;
  recommendation: string;
  options: z.infer<typeof ClarificationOptions>;
  recommendedOption: number | null;
  scope: ClarificationScope;
  taskIds: string[];
}

export interface ClarificationPort {
  list(filter: { statuses: ClarificationStatus[]; limit: number }): Promise<Clarification[]>;
  get(id: string): Promise<Clarification | null>;
  /** Roller håndheves i databasen: koordinator eller kontroll. Samme åpne tittel → oppgavene knyttes til. */
  raise(
    keyId: string,
    input: RaiseClarificationInput,
  ): Promise<ClarificationOutcome<{ created: boolean; clarification: Clarification }>>;
  /**
   * Registrer svaret. `keyId` null betyr appen på vegne av en innlogget administrator (sjekket før kallet);
   * ellers bare koordinatoren. Tilknyttede blokkerte oppgaver settes i gang igjen med svaret.
   */
  decide(
    keyId: string | null,
    input: {
      id: string;
      answer: string;
      chosenOption: number | null;
      decidedBy: string;
      scope?: ClarificationScope;
    },
  ): Promise<ClarificationOutcome<{ clarification: Clarification; unblockedTaskIds: string[] }>>;
  /** Trekk et åpent spørsmål eller avvikle en gjeldende regel (kun koordinator). */
  close(keyId: string, id: string, note: string): Promise<ClarificationOutcome<Clarification>>;
}

const CLARIFICATION_REJECTION_MESSAGES: Record<ClarificationRejection, string> = {
  forbidden: "Nøkkelen din har ikke lov til dette.",
  not_found: "Fant ikke spørsmålet.",
  not_open: "Spørsmålet er ikke åpent lenger (allerede avgjort, trukket eller avviklet).",
  invalid_answer: "Svaret (og hvem som avgjorde) må ha tekst, høyst 2000 tegn.",
  invalid_option: "Svarvalget finnes ikke for dette spørsmålet.",
  unknown_task: "En eller flere av oppgavene finnes ikke.",
};

/** Lesing av gjeldende regler skal aldri velte et oppslag (f.eks. før migrasjonen er kjørt). */
export async function loadDecidedRules(ports: AgentApiPorts): Promise<Clarification[]> {
  if (!ports.clarifications) return [];
  try {
    return await ports.clarifications.list({ statuses: ["decided"], limit: 500 });
  } catch {
    return [];
  }
}

/** Slik agenten ser en regel: hva den gjelder, regelen selv, og hvem som avgjorde når. */
export function presentRule(rule: Clarification) {
  return {
    id: rule.id,
    title: rule.title,
    rule: rule.answer,
    scope: rule.scope,
    decidedBy: rule.decidedBy,
    decidedAt: rule.decidedAt,
  };
}

/** Ingrediensens id, slug og kategori som mål for en regel. */
export function ingredientTarget(
  ingredient: Pick<Ingredient, "id" | "slug" | "category">,
  extra: Omit<ClarificationTarget, "ingredientKeys" | "category"> = {},
): ClarificationTarget {
  return {
    ingredientKeys: [ingredient.id, ingredient.slug],
    category: ingredient.category,
    ...extra,
  };
}

function stringField(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Målet for en oppgave: ingrediensen (id/slug fra oppgaven, kategori fra innholdet når den finnes),
 * dimensjonen i `subjectDetail` (også `<dimensjon>:not_applicable`) og oppgavetypen.
 */
export async function taskTarget(
  ports: AgentApiPorts,
  task: AgentTask,
): Promise<ClarificationTarget> {
  const dimension = IngredientGapDimension.safeParse(task.subjectDetail.split(":")[0]);
  const base: ClarificationTarget = {
    dimension: dimension.success ? dimension.data : null,
    taskKind: task.kind,
  };
  if (task.subjectType !== "ingredient") return { ...base, ingredientKeys: [] };
  const keys = [task.subjectId, stringField(task.payload, "slug")].filter(
    (key): key is string => key !== null,
  );
  const ingredient = (await ports.content.listIngredients()).find(
    (item) => keys.includes(item.id) || keys.includes(item.slug),
  );
  return {
    ...base,
    ingredientKeys: ingredient ? [...new Set([...keys, ingredient.id, ingredient.slug])] : keys,
    category: ingredient?.category ?? stringField(task.payload, "category"),
  };
}

/** Gjeldende regler for en ingrediens (alle dimensjoner og oppgavetyper). */
export async function applicableRulesForIngredient(
  ports: AgentApiPorts,
  ingredient: Pick<Ingredient, "id" | "slug" | "category">,
) {
  const rules = await loadDecidedRules(ports);
  return applicableClarificationRules(rules, ingredientTarget(ingredient)).map(presentRule);
}

/** Gjeldende regler for en oppgave (tom liste når ingen finnes eller de ikke kan leses). */
export async function rulesForTask(ports: AgentApiPorts, task: AgentTask) {
  const rules = await loadDecidedRules(ports);
  if (rules.length === 0) return [];
  return applicableClarificationRules(rules, await taskTarget(ports, task)).map(presentRule);
}

/** Grunnen kontrolløren setter når en underkjent fylling ikke skal prøves på nytt før avklaring. */
export const BLOCKED_BY_REVIEW = "rejected_by_review";

const BLOCKED_REASON_TEXT: Record<string, string> = {
  needs_clarification: "En agent ga fra seg oppgaven fordi den trenger en avklaring.",
  max_attempts: "Oppgaven brukte opp forsøkene uten å lykkes.",
  [BLOCKED_BY_REVIEW]:
    "Kontrolløren underkjente fyllingen og ba om avklaring før hullet prøves på nytt.",
};

function describeBlockedReason(reason: string | null): string {
  return (reason && BLOCKED_REASON_TEXT[reason]) ?? "Oppgaven venter på avklaring.";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Det koordinatoren trenger for å svare: hva det gjelder, hvorfor den står, og hva som er prøvd. */
function summarizeBlockedTask(task: AgentTask) {
  const rejected = asRecord(task.payload.rejected);
  const clarifications = Array.isArray(task.payload.clarifications)
    ? task.payload.clarifications
    : [];
  return {
    id: task.id,
    kind: task.kind,
    subjectType: task.subjectType,
    subjectId: task.subjectId,
    subjectDetail: task.subjectDetail,
    name: typeof task.payload.name === "string" ? task.payload.name : null,
    slug: typeof task.payload.slug === "string" ? task.payload.slug : null,
    blockedReason: task.blockedReason,
    why: describeBlockedReason(task.blockedReason),
    lastNote: task.lastNote,
    rejected: rejected
      ? { lookupKey: rejected.lookupKey ?? null, reason: rejected.reason ?? null }
      : null,
    attempts: task.attempts,
    earlierClarifications: clarifications.length,
    updatedAt: task.updatedAt,
  };
}

function presentClarification(item: Clarification) {
  return {
    id: item.id,
    status: item.status,
    title: item.title,
    question: item.question,
    background: item.background,
    recommendation: item.recommendation,
    options: item.options,
    recommendedOption: item.recommendedOption,
    scope: item.scope,
    taskIds: item.taskIds,
    raisedBy: item.raisedBy,
    raisedAt: item.raisedAt,
    ...(item.answer
      ? {
          rule: item.answer,
          chosenOption: item.chosenOption,
          decidedBy: item.decidedBy,
          decidedAt: item.decidedAt,
        }
      : {}),
    ...(item.closedNote ? { closedNote: item.closedNote, closedAt: item.closedAt } : {}),
  };
}

export function clarificationActions(deps: {
  ok: (data: unknown) => ActionResult;
  fail: (code: string, message: string, details?: unknown) => ActionResult;
  fromQueue: <T>(outcome: QueueOutcome<T>, map: (value: T) => unknown) => ActionResult;
  presentTask: (task: AgentTask, caller: Caller) => AgentTask;
}): ActionDefinition[] {
  const { ok, fail, fromQueue, presentTask } = deps;

  const fromClarification = <T>(
    outcome: ClarificationOutcome<T>,
    map: (value: T) => unknown,
  ): ActionResult =>
    outcome.ok
      ? ok(map(outcome.value))
      : fail(outcome.code, CLARIFICATION_REJECTION_MESSAGES[outcome.code]);

  const withPort = async (
    ports: AgentApiPorts,
    run: (port: ClarificationPort) => Promise<ActionResult>,
  ): Promise<ActionResult> =>
    ports.clarifications
      ? run(ports.clarifications)
      : fail("unavailable", "Avklaringskøen er ikke tilgjengelig her.");

  const listInput = z
    .object({
      kinds: z.array(AgentTaskKind).min(1).optional(),
      limit: z.number().int().min(1).max(200).default(50),
    })
    .strict();

  const answerInput = z
    .object({
      taskId: z.string().uuid(),
      answer: z.string().trim().min(5).max(2000),
    })
    .strict();

  const list: ActionDefinition<typeof listInput> = {
    name: "list_blocked_tasks",
    description:
      "Avklaringskøen: blokkerte oppgaver som venter på et svar, med hvorfor de står (why), siste merknad, eventuell underkjenning fra kontrollen og waitingOn (et åpent spørsmål til repo-eier som oppgaven alt er knyttet til). Koordinatoren svarer med answer_blocked_task, eller samler oppgaver med samme faglige årsak i ett spørsmål med raise_clarification.",
    roles: ["koordinator", "kontroll", "les"],
    input: listInput,
    handler: async (ports, _caller, input) => {
      const [tasks, open] = await Promise.all([
        ports.queue.list({ statuses: ["blocked"], kinds: input.kinds, limit: input.limit }),
        ports.clarifications
          ? ports.clarifications.list({ statuses: ["open"], limit: 200 }).catch(() => [])
          : Promise.resolve([]),
      ]);
      return ok({
        count: tasks.length,
        tasks: tasks.map((task) => {
          const waiting = open.find((item) => item.taskIds.includes(task.id));
          return {
            ...summarizeBlockedTask(task),
            waitingOn: waiting ? { clarificationId: waiting.id, title: waiting.title } : null,
          };
        }),
      });
    },
  };

  const answer: ActionDefinition<typeof answerInput> = {
    name: "answer_blocked_task",
    description:
      "Svar på en blokkert oppgave (kun koordinator) når svaret er praktisk og ikke en faglig/normativ avgjørelse. Svaret lagres i oppgavens payload.clarifications, forsøkene nullstilles og oppgaven blir ledig igjen, så neste agent ser svaret. Skriv svaret som en konkret instruks (f.eks. hvilken kategori som gjelder, eller hva som må unngås). Trenger det repo-eiers vurdering, bruk raise_clarification i stedet.",
    roles: ["koordinator"],
    loggedByQueue: true,
    input: answerInput,
    handler: async (ports, caller, input) =>
      fromQueue(await ports.queue.answerBlocked(caller.keyId, input.taskId, input.answer), (task) =>
        presentTask(task, caller),
      ),
  };

  const listClarificationsInput = z
    .object({
      statuses: z.array(ClarificationStatus).min(1).default(["open"]),
      ingredient: z.string().trim().min(1).max(200).optional(),
      dimension: IngredientGapDimension.optional(),
      limit: z.number().int().min(1).max(200).default(50),
    })
    .strict();

  const listClarifications: ActionDefinition<typeof listClarificationsInput> = {
    name: "list_clarifications",
    description:
      'Spørsmål til repo-eier og reglene svarene ble til. Standard: åpne spørsmål. Med statuses ["decided"] får du gjeldende regler (rule = svaret agentene skal følge). Filtrer på ingredient (id eller slug) og/eller dimension for å se hva som gjelder der. Sjekk dette før du stiller et nytt spørsmål.',
    roles: ["koordinator", "kontroll", "kunnskap", "les"],
    input: listClarificationsInput,
    handler: (ports, _caller, input) =>
      withPort(ports, async (port) => {
        const items = await port.list({ statuses: input.statuses, limit: 200 });
        let target: ClarificationTarget | null = null;
        if (input.ingredient) {
          const key = input.ingredient;
          const ingredient = (await ports.content.listIngredients()).find(
            (item) => item.id === key || item.slug === key,
          );
          target = ingredient
            ? ingredientTarget(ingredient, { dimension: input.dimension })
            : { ingredientKeys: [key], dimension: input.dimension };
        }
        const filtered = items.filter((item) => {
          if (target) return clarificationScopeMatches(item.scope, target);
          if (input.dimension) {
            const dims = item.scope.dimensions;
            return !dims || dims.includes(input.dimension);
          }
          return true;
        });
        return ok({
          count: Math.min(filtered.length, input.limit),
          clarifications: filtered.slice(0, input.limit).map(presentClarification),
        });
      }),
  };

  const raiseInput = z
    .object({
      title: z.string().trim().min(5).max(200),
      question: z.string().trim().min(10).max(2000),
      background: z.string().trim().max(4000).default(""),
      recommendation: z.string().trim().max(2000).default(""),
      options: ClarificationOptions,
      recommendedOption: z.number().int().min(0).max(3).nullable().default(null),
      scope: ClarificationScope,
      taskIds: z.array(z.string().uuid()).max(100).default([]),
    })
    .strict()
    .refine(
      (input) => input.recommendedOption === null || input.recommendedOption < input.options.length,
      { message: "recommendedOption må peke på et av svarvalgene.", path: ["recommendedOption"] },
    );

  const raise: ActionDefinition<typeof raiseInput> = {
    name: "raise_clarification",
    description:
      "Still repo-eier et faglig/normativt spørsmål (koordinator eller kontroll) når agentene ikke kan avgjøre det selv. Skriv på hverdagsnorsk for en ikke-tekniker: title (kort spørsmål), question (problemstillingen), background (hva som er prøvd og hvilke kilder som finnes), recommendation (anbefaling med begrunnelse), 2–4 options (label + consequence: regelen agentene følger hvis valget tas) og scope (virkeområdet: ingredients, categories, dimensions og/eller taskKinds – så smalt som mulig, men bredt nok til at samme spørsmål ikke kommer igjen). Knytt blokkerte oppgaver som venter på svaret med taskIds. Finnes et åpent spørsmål med samme tittel, knyttes oppgavene til det. Sjekk list_clarifications først.",
    roles: ["koordinator", "kontroll"],
    loggedByQueue: true,
    input: raiseInput,
    handler: (ports, caller, input) =>
      withPort(ports, async (port) =>
        fromClarification(await port.raise(caller.keyId, input), (value) => ({
          created: value.created,
          clarification: presentClarification(value.clarification),
        })),
      ),
  };

  const decideInput = z
    .object({
      clarificationId: z.string().uuid(),
      chosenOption: z.number().int().min(0).max(3).nullable().default(null),
      comment: z.string().trim().max(1500).default(""),
      decidedBy: z.string().trim().min(3).max(200),
      scope: ClarificationScope.optional(),
    })
    .strict()
    .refine((input) => input.chosenOption !== null || input.comment.length >= 5, {
      message: "Velg et svarvalg (chosenOption) eller skriv svaret i comment.",
      path: ["chosenOption"],
    });

  const decide: ActionDefinition<typeof decideInput> = {
    name: "decide_clarification",
    description:
      "Registrer repo-eiers svar på et åpent spørsmål (kun koordinator). Bruk BARE når repo-eier faktisk har svart (oppgi hvem og hvor i decidedBy, f.eks. «Peder i Dev-prosjektet»). Velg chosenOption og/eller skriv svaret med repo-eiers ord i comment. Du kan snevre inn virkeområdet med scope. Svaret blir en gjeldende regel som følger med oppgaver og ingrediensoppslag den gjelder for, og tilknyttede blokkerte oppgaver blir ledige igjen med svaret.",
    roles: ["koordinator"],
    loggedByQueue: true,
    input: decideInput,
    handler: (ports, caller, input) =>
      withPort(ports, async (port) => {
        const item = await port.get(input.clarificationId);
        if (!item) return fail("not_found", CLARIFICATION_REJECTION_MESSAGES.not_found);
        if (input.chosenOption !== null && input.chosenOption >= item.options.length) {
          return fail("invalid_option", CLARIFICATION_REJECTION_MESSAGES.invalid_option);
        }
        return fromClarification(
          await port.decide(caller.keyId, {
            id: item.id,
            answer: clarificationAnswerText(item.options, input.chosenOption, input.comment),
            chosenOption: input.chosenOption,
            decidedBy: input.decidedBy,
            scope: input.scope,
          }),
          (value) => ({
            clarification: presentClarification(value.clarification),
            unblockedTaskIds: value.unblockedTaskIds,
          }),
        );
      }),
  };

  const closeInput = z
    .object({
      clarificationId: z.string().uuid(),
      note: z.string().trim().min(5).max(2000),
    })
    .strict();

  const close: ActionDefinition<typeof closeInput> = {
    name: "close_clarification",
    description:
      "Trekk et åpent spørsmål som ikke trengs lenger, eller avvikle en gjeldende regel som ikke skal gjelde mer (kun koordinator). Skriv hvorfor i note. Tilknyttede oppgaver røres ikke.",
    roles: ["koordinator"],
    loggedByQueue: true,
    input: closeInput,
    handler: (ports, caller, input) =>
      withPort(ports, async (port) =>
        fromClarification(
          await port.close(caller.keyId, input.clarificationId, input.note),
          presentClarification,
        ),
      ),
  };

  return [list, answer, listClarifications, raise, decide, close] as unknown as ActionDefinition[];
}

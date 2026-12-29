import { z } from "zod";
import {
  AgentTaskKind,
  applicableClarificationRules,
  clarificationAnswerText,
  clarificationGrants,
  rulesGranting,
  clarificationScopeMatches,
  ClarificationOptions,
  ClarificationScope,
  CLARIFICATION_ANSWER_MAX,
  CLARIFICATION_COMMENT_MAX,
  ClarificationStatus,
  IngredientGapDimension,
  isScopeNarrowerOrEqual,
  type AgentTask,
  type Clarification,
  type ClarificationGrant,
  type ClarificationTarget,
  type Ingredient,
} from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import { findIngredient, ingredientKeys } from "./ingredientLookup";
import type { AgentApiPorts, Caller, QueueOutcome } from "./ports";

/**
 * Avklaringskøen, del 1 (ADR 0177 pkt. 4). Blokkerte oppgaver venter på et svar: en agent ga den fra
 * seg (`needs_clarification`), den brukte opp forsøkene (`max_attempts`), eller kontrolløren underkjente
 * en fylling og ba om avklaring før et nytt forsøk (`rejected_by_review`). Koordinatoren lister dem og
 * setter dem ledige igjen med et svar, som følger med oppgaven i `payload.clarifications`.
 */

/**
 * Del 2 (ADR 0182): spørsmål som krever repo-eiers faglige/normative vurdering, med svarvalg og et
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
  /** Sist endret først; `offset` for å lese side for side (rekkefølgen er stabil). */
  list(filter: {
    statuses: ClarificationStatus[];
    limit: number;
    offset?: number;
  }): Promise<Clarification[]>;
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

const PAGE_SIZE = 200;

/** Alle spørsmål med gitte statuser, side for side, så ingen faller bort før filtreringen. */
export async function listAllClarifications(
  port: ClarificationPort,
  statuses: ClarificationStatus[],
): Promise<Clarification[]> {
  const all: Clarification[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await port.list({ statuses, limit: PAGE_SIZE, offset });
    all.push(...page);
    if (page.length < PAGE_SIZE) return all;
  }
}

/** Gjeldende regler. Kaster videre; kallerne avgjør hva som skjer når de ikke kan leses. */
async function loadDecidedRules(ports: AgentApiPorts): Promise<Clarification[]> {
  return ports.clarifications ? listAllClarifications(ports.clarifications, ["decided"]) : [];
}

/** Slik agenten ser en regel: hva den gjelder, regelen selv, og hvem som avgjorde når. */
export function presentRule(rule: Clarification) {
  return {
    id: rule.id,
    title: rule.title,
    rule: rule.answer,
    scope: rule.scope,
    // Handlinger regelen eksplisitt gir lov til (ADR 0184).
    grants: clarificationGrants(rule),
    decidedBy: rule.decidedBy,
    decidedAt: rule.decidedAt,
  };
}

/** Ingrediensens id, slug og kategori som mål for en regel. */
export function ingredientTarget(
  ports: AgentApiPorts,
  ingredient: Pick<Ingredient, "id" | "slug" | "category">,
  extra: Omit<ClarificationTarget, "ingredientKeys" | "category"> = {},
): ClarificationTarget {
  return {
    ingredientKeys: ingredientKeys(ports, ingredient),
    category: ingredient.category,
    ...extra,
  };
}

function stringField(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Hva slags arbeid en kontrolloppgave gjelder, lest av handlingen den avgjøres med. En lånt vekt foreslås for
 * et oppskriftsproblem, så kontrolløren ser de samme reglene.
 */
const REVIEWED_TASK_KIND: Readonly<Record<string, AgentTask["kind"]>> = {
  review_not_applicable: "fill_gap",
  review_new_ingredient: "review_ingredient",
  review_recipe_issue: "resolve_recipe_issue",
  review_borrowed_weight: "resolve_recipe_issue",
  review_recipe_decision: "review_recipe",
};

/** Oppgavetypen kontrollen gjelder, eller null når den ikke kan leses (da brukes bare `quality_check`). */
function reviewedTaskKind(task: AgentTask, isGap: boolean): AgentTask["kind"] | null {
  if (task.kind !== "quality_check") return null;
  const reviewWith = stringField(task.payload, "reviewWith");
  // Kontroll av en fylling har ingen `reviewWith`, bare dimensjonen i `subjectDetail`.
  return reviewWith ? (REVIEWED_TASK_KIND[reviewWith] ?? null) : isGap ? "fill_gap" : null;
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
    reviewedTaskKind: reviewedTaskKind(task, dimension.success),
  };
  if (task.kind === "resolve_recipe_issue" && ports.recipeIssues) {
    // Et oppskriftsproblem på en ingredienslinje: regelen gjelder linjens ingrediens.
    const found = await ports.recipeIssues.getIssue(task.subjectDetail);
    const line =
      found && "issue" in found
        ? found.recipe.ingredients.find(
            (item) => item.position === found.issue.subject.linePosition,
          )
        : undefined;
    if (line) return { ...base, ...(await ingredientKeysFor(ports, [line.ingredientId])) };
  }
  if (task.subjectType !== "ingredient") return { ...base, ingredientKeys: [] };
  const keys = [task.subjectId, stringField(task.payload, "slug")].filter(
    (key): key is string => key !== null,
  );
  const found = await ingredientKeysFor(ports, keys);
  return { ...base, ...found, category: found.category ?? stringField(task.payload, "category") };
}

/** Alle nøkler (id, slug) og kategorien til ingrediensen som en av `keys` peker på. */
async function ingredientKeysFor(
  ports: AgentApiPorts,
  keys: readonly string[],
): Promise<{ ingredientKeys: string[]; category: string | null }> {
  const ingredient = findIngredient(ports, await ports.content.listIngredients(), ...keys);
  return {
    ingredientKeys: ingredient
      ? [...new Set([...keys, ...ingredientKeys(ports, ingredient)])]
      : [...keys],
    category: ingredient?.category ?? null,
  };
}

/**
 * Avgjorte regler som gjelder en ingrediens for en oppgavetype OG eksplisitt gir lov til handlingen
 * (`grants` på det valgte svaret, ADR 0184). Svarteksten tolkes aldri. Kaster ved lagringsfeil.
 */
export async function decidedRulesGranting(
  ports: AgentApiPorts,
  grant: ClarificationGrant,
  ingredientId: string,
  taskKind: AgentTask["kind"],
): Promise<Clarification[]> {
  const rules = await loadDecidedRules(ports);
  if (rules.length === 0) return [];
  return rulesGranting(rules, grant, {
    ...(await ingredientKeysFor(ports, [ingredientId])),
    // Ingen dimensjon: en regel som er avgrenset til en dimensjon (pris, klima …), gjelder ikke her.
    dimension: null,
    taskKind,
  });
}

type PresentedRule = ReturnType<typeof presentRule>;

/**
 * Regler er tilleggsinformasjon: kan de ikke leses (f.eks. før migrasjonen er kjørt, eller ved en feil i
 * oppslaget), skal selve kallet likevel lykkes – uten regler og med `rulesUnavailable: true`. Ellers kunne
 * en feil etter et vellykket uttak få agenten til å miste oppgaven og håndtaket.
 */
async function safeRules(
  load: () => Promise<PresentedRule[]>,
): Promise<{ rules: PresentedRule[]; rulesUnavailable?: true }> {
  try {
    return { rules: await load() };
  } catch {
    return { rules: [], rulesUnavailable: true };
  }
}

/** Regler som bare er avgrenset til oppgavetyper, handler om arbeidet med oppskrifter, ikke ingrediensen. */
const concernsIngredients = ({ scope }: Clarification) =>
  Boolean(scope.ingredients || scope.categories || scope.dimensions);

/** Gjeldende regler for en ingrediens (alle dimensjoner og oppgavetyper). */
export function applicableRulesForIngredient(
  ports: AgentApiPorts,
  ingredient: Pick<Ingredient, "id" | "slug" | "category">,
) {
  return safeRules(async () =>
    applicableClarificationRules(
      (await loadDecidedRules(ports)).filter(concernsIngredients),
      ingredientTarget(ports, ingredient),
    ).map(presentRule),
  );
}

/** Gjeldende regler for en oppgave (feiler aldri; se `safeRules`). */
export function rulesForTask(ports: AgentApiPorts, task: AgentTask) {
  return safeRules(async () => {
    const rules = await loadDecidedRules(ports);
    if (rules.length === 0) return [];
    return applicableClarificationRules(rules, await taskTarget(ports, task)).map(presentRule);
  });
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
          ? listAllClarifications(ports.clarifications, ["open"]).catch(() => [])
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
      "Svar på en blokkert oppgave (kun koordinator) når svaret er praktisk eller følger av gjeldende regler, ADR-er eller vedtatt metode (nevn hvilken), og ikke krever et nytt faglig prinsipp, en normativ vekt eller en metodeendring. Svaret lagres i oppgavens payload.clarifications, forsøkene nullstilles og oppgaven blir ledig igjen, så neste agent ser svaret. Skriv svaret som en konkret instruks (f.eks. hvilken kategori som gjelder, eller hva som må unngås). Krever det et slikt nytt valg, bruk raise_clarification i stedet.",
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
        const items = await listAllClarifications(port, input.statuses);
        let target: ClarificationTarget | null = null;
        if (input.ingredient) {
          const key = input.ingredient;
          const ingredient = findIngredient(ports, await ports.content.listIngredients(), key);
          target = ingredient
            ? ingredientTarget(ports, ingredient, { dimension: input.dimension })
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
      'Still repo-eier et faglig/normativt spørsmål (koordinator eller kontroll) bare når det krever et nytt faglig prinsipp, en normativ vekt eller en metodeendring som ikke følger av gjeldende regler eller vedtak, og koordinatoren ikke kan avgjøre det. Skriv på hverdagsnorsk for en ikke-tekniker: title (kort spørsmål), question (problemstillingen), background (hva som er prøvd og hvilke kilder som finnes), recommendation (anbefaling med begrunnelse), 2–4 options (label + consequence: regelen agentene følger hvis valget tas; grants: handlinger valget eksplisitt gir lov til, ["accept_unspecified"] for å godta en oppskriftslinje uten mengde, ["fill_environment_hole"] for å fylle et ærlig miljøhull med en stedfortreder, ["assume_water_density"] for å regne en væske uten kildebelagt tetthet som vann, 1 g/ml, merket som antakelse, ["standard_portion"] for å gi en linje uten mengde én kildebelagt standardporsjon per person, regnet ut av koden, ["relative_quantity"] for at koden regner ut en relativ mengde («¾ av tomatens vekt») fra den andre linjens vekt, ["frying_oil_uptake"] for at koden regner ut olje til frityr fra et kildebelagt oljeopptak for retten, ["foreign_dairy_proxy"] for at importert meieri av kumelk får norsk melkeku som merket stedfortreder for dyrevelferd, ["drained_fraction"] for at en vare i lake uten oppgitt avrent vekt prises med standardens kildebelagte andel, ["cooking_fat_estimate"] for at koden regner ut smør og olje til steking i panne eller på brød fra Matvaretabellen, merket som anslag, ["bread_oil_estimate"] for det samme for olje som helles over brød, ["dish_oil_estimate"] for at olje som dryppes over en salat eller en annen ferdig rett, får en fast mengde per porsjon, regnet ut av koden og merket som anslag, ["oven_fat_estimate"] for at koden regner ut smør og olje som smøres på eller blandes med mat som stekes i ovnen, med samme tall som for stekepanne og merket som anslag, ["coating_adherence"] for at koden bare regner med det av mel og strø som fester seg når fisk paneres (prisen gjelder fortsatt alt), ["package_weight"] for at «1 pakke» uten vekt i kilden får vekten av en vanlig norsk pakke, hentet av koden fra butikkvaren prisen bygger på, ["whole_item_weight"] for det samme for «1 bunt», «1 brød» og andre hele salgsenheter, eller ["borrow_weight"] for at en ingrediens uten vekt per volum eller stykk kan låne vekten fra en lignende matvare i Matvaretabellen) og scope (virkeområdet: ingredients (bruk slug), categories, dimensions og/eller taskKinds – så smalt som mulig, men bredt nok til at samme spørsmål ikke kommer igjen. NB: bare dimensions og/eller taskKinds gjelder i praksis for alle ingredienser, så velg det bevisst). Knytt blokkerte oppgaver som venter på svaret med taskIds. Finnes et åpent spørsmål med samme tittel, knyttes oppgavene til det. Sjekk list_clarifications først.',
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
      comment: z.string().trim().max(CLARIFICATION_COMMENT_MAX).default(""),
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
        if (input.scope && !isScopeNarrowerOrEqual(item.scope, input.scope)) {
          return fail(
            "scope_wider",
            "Virkeområdet kan bare snevres inn: behold hvert felt som var satt, med en delmengde av verdiene (nye felt kan legges til).",
            { original: item.scope },
          );
        }
        const answer = clarificationAnswerText(item.options, input.chosenOption, input.comment);
        if (answer.length > CLARIFICATION_ANSWER_MAX) {
          return fail("invalid_answer", CLARIFICATION_REJECTION_MESSAGES.invalid_answer);
        }
        return fromClarification(
          await port.decide(caller.keyId, {
            id: item.id,
            answer,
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

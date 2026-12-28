import { z } from "zod";
import {
  IngredientCategory,
  isCategoryCorrection,
  type AgentTask,
  type IngredientReviewDecision,
} from "@etisk-mat/domain";
import { corpusFoodNames, matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import type { ActionDefinition, ActionResult } from "./actions";
import { BLOCKED_BY_REVIEW } from "./clarification";
import {
  buildIngredientIndex,
  checkChoice,
  exactMatches,
  nearMatches,
  NEW_INGREDIENT_CHOICES,
  type IndexedIngredient,
  type IngredientIndex,
  type NewIngredientChoice,
  isEarlier,
  type PendingProposal,
} from "./ingredientDedup";
import { databaseIngredientIdFor } from "./ingredientLookup";
import type { AgentApiPorts } from "./ports";
import {
  createTaskHolder,
  isActionResult,
  listActiveReviews,
  listAllTasks,
  type TaskHelpers,
} from "./taskHold";

/**
 * Nye ingredienser som agentoppgave (ADR 0180, adminavvikling trinn B).
 *
 * Pipelinen foreslår nye ingredienser som utkast (status `draft`). En agent tar en `review_ingredient`-
 * oppgave, søker i eksisterende ingredienser og aliaser og velger én av tre: slå sammen med en
 * eksisterende (`merge`), legge navnet til som alias på en eksisterende (`alias`) eller opprette ny
 * (`create_new`). Koden avgjør deterministisk hva som er et duplikat (`ingredientDedup.ts`), og ingenting
 * lagres før en uavhengig kontrollør har godkjent valget med `review_new_ingredient`. Da skrives
 * beslutningen til `ingredient_review_decisions`, som fil-køen og katalogen leser. Usikre tilfeller går
 * til avklaringskøen.
 *
 * Pipelinen gjetter en grov kategori på utkastet (ofte «annet»). Sammen med `create_new` kan agenten
 * foreslå en riktigere kategori (#683). Den kontrolleres og lagres sammen med valget, som samme
 * kategorirettelse redaktøren kan gjøre på ingredienssiden.
 */

/** Utfallet av overføringen fra fil-pipelinen (`syncFromPipeline`). */
export type PipelineIngredientSync =
  | {
      ok: true;
      added: string[];
      conflicts: string[];
      remaining: number;
      /** Databasens id-er for utkastene ingen oppskrift i fil-køen bruker lenger. */
      unusedDraftIds: string[];
    }
  | { ok: false; message: string };

export interface NewIngredientPort {
  /**
   * Overfører nye ingredienser fra fil-pipelinen til databasen, så de kan legges i køen. Legger bare til
   * det som mangler. Mangler porten (tester, CLI uten fil-kø), brukes databasen som den er.
   */
  syncFromPipeline?(): Promise<PipelineIngredientSync>;
  listDecisions(): Promise<IngredientReviewDecision[]>;
  /** Hva Matvaretabellen kaller matvaren, for ingredienser med næring lagret i databasen (ADR 0185). */
  listSourceNames?(): Promise<Array<{ ingredientId: string; name: string }>>;
  /** Lagrer beslutningen bare når ingrediensen ikke er vurdert fra før (en admin kan ha rukket det). */
  recordDecision(input: {
    ingredientId: string;
    decision: "approved_new" | "matched_existing";
    matchedIngredientId: string | null;
    notes: string;
    reviewedBy: string;
  }): Promise<
    { ok: true } | { ok: false; code: "already_decided"; existing: IngredientReviewDecision }
  >;
  /** Legger til et alias (idempotent). `alias_taken` når navnet allerede tilhører en annen ingrediens. */
  addAlias(input: {
    ingredientId: string;
    alias: string;
  }): Promise<{ ok: true; created: boolean } | { ok: false; code: "alias_taken"; message: string }>;
  /**
   * Lagrer kategorien for ingrediensen (fil-id). En kategori som alt er rettet, røres aldri; da er
   * `stored` false.
   */
  setCategory(input: {
    ingredientId: string;
    category: IngredientCategory;
  }): Promise<{ stored: boolean }>;
}

/** Kontrolloppgavene for nye ingredienser skilles fra fyllkontroller på `subjectDetail`. */
export const NEW_INGREDIENT_REVIEW_DETAIL = "new_ingredient";
const REVIEW_WITH = "review_new_ingredient";

const mapId = createFixtureIdToUuidMapper();
let corpusIdsCache: string[] | null = null;
function corpusIds(): string[] {
  corpusIdsCache ??= matvaretabellenImport.ingredients.map((ingredient) => ingredient.id);
  return corpusIdsCache;
}

async function loadIndex(ports: AgentApiPorts, port: NewIngredientPort): Promise<IngredientIndex> {
  const [ingredients, aliases, decisions, sourceNames] = await Promise.all([
    ports.content.listIngredients(),
    ports.content.listAliases(),
    port.listDecisions(),
    port.listSourceNames?.() ?? [],
  ]);
  return buildIngredientIndex({
    ingredients,
    aliases,
    decisions,
    corpusIds: corpusIds(),
    mapId,
    sourceNames: [...corpusFoodNames(), ...sourceNames],
  });
}

/**
 * ALLE aktive kontrolloppgaver for nye ingredienser (avgjort av en agent, ikke kontrollert ennå).
 * Filtreres på `subjectDetail` i databasen og leses side for side, så dedup aldri overser et forslag.
 */
function activeReviews(ports: AgentApiPorts): Promise<AgentTask[]> {
  return listActiveReviews(ports, [NEW_INGREDIENT_REVIEW_DETAIL], REVIEW_WITH);
}

function toProposal(task: AgentTask): PendingProposal | null {
  const choice = task.payload.choice;
  if (!(NEW_INGREDIENT_CHOICES as readonly unknown[]).includes(choice)) return null;
  return {
    taskId: task.id,
    createdAt: task.createdAt,
    ingredientId: task.subjectId,
    choice: choice as NewIngredientChoice,
    name: typeof task.payload.name === "string" ? task.payload.name : "",
    alias: typeof task.payload.alias === "string" ? task.payload.alias : null,
  };
}

const DRAFT_UNUSED = "Ingen oppskrift bruker ingrediensen lenger, så det er ingenting å vurdere.";

/**
 * Utkastene verken fil-køen, oppskriftene i databasen eller redaktørendringene bruker. Kan ikke
 * redaktørendringene leses, regnes ingen som ubrukt.
 */
async function unusedDrafts(
  ports: AgentApiPorts,
  synced: PipelineIngredientSync | undefined,
): Promise<ReadonlySet<string>> {
  if (!synced?.ok || synced.unusedDraftIds.length === 0) return new Set();
  const [recipes, overrides] = await Promise.all([
    ports.content.listRecipes(),
    ports.content.listRecipeOverrides().catch(() => null),
  ]);
  if (overrides === null) return new Set();
  const used = new Set(
    [...recipes, ...overrides].flatMap(({ ingredients }) =>
      ingredients.map(({ ingredientId }) => databaseIngredientIdFor(ports, ingredientId)),
    ),
  );
  return new Set(synced.unusedDraftIds.filter((id) => !used.has(id)));
}

/**
 * Avbryter oppgavene om utkast som er rettet bort fra oppskriftene, også de blokkerte: svaret de venter på,
 * trengs ikke lenger. Reserverte leses ikke her og leverer agenten selv; bare en oppgave som reserveres mellom
 * lesingen og avbruddet, blir avbrutt likevel. Brukes utkastet igjen, lages en ny oppgave.
 */
async function cancelUnusedDraftTasks(
  ports: AgentApiPorts,
  unused: ReadonlySet<string>,
): Promise<number> {
  if (unused.size === 0) return 0;
  const waiting = await listAllTasks(ports, {
    statuses: ["pending", "blocked"],
    kinds: ["review_ingredient"],
  });
  let cancelled = 0;
  for (const { kind, subjectType, subjectId, subjectDetail } of waiting) {
    if (!unused.has(subjectId)) continue;
    cancelled += await ports.queue.cancelSubject({
      kind,
      subjectType,
      subjectId,
      subjectDetail,
      reason: DRAFT_UNUSED,
    });
  }
  return cancelled;
}

function describeDraft(entry: IndexedIngredient) {
  return {
    id: entry.id,
    fixtureId: entry.fixtureId,
    slug: entry.slug,
    name: entry.name,
    category: entry.category,
    note: entry.description,
  };
}

function describeTarget(entry: IndexedIngredient | null) {
  return entry
    ? { id: entry.id, fixtureId: entry.fixtureId, slug: entry.slug, name: entry.name }
    : null;
}

const Choice = z.enum(NEW_INGREDIENT_CHOICES);

export function newIngredientActions(helpers: TaskHelpers): ActionDefinition[] {
  const { ok, fail } = helpers;

  const portOrFail = (ports: AgentApiPorts): NewIngredientPort | ActionResult =>
    ports.newIngredients ??
    fail("unavailable", "Vurdering av nye ingredienser er ikke tilgjengelig her.");
  const isResult = isActionResult;
  const holdTask = createTaskHolder(helpers);

  const enqueueInput = z.object({ limit: z.number().int().min(1).max(200).default(50) }).strict();
  const enqueue: ActionDefinition<typeof enqueueInput> = {
    name: "enqueue_new_ingredient_tasks",
    description:
      "Legg nye ingrediensutkast fra pipelinen (uten beslutning) inn i køen som review_ingredient-oppgaver (kun koordinator). Nye ingredienser fra siste kjøring overføres først fra pipelinen til databasen (fromPipeline). Er fromPipeline.remaining over 0, kall handlingen igjen. Idempotent: utkast som alt har en aktiv oppgave eller venter på kontroll, hoppes over. Oppgaver om utkast ingen oppskrift bruker lenger, avbrytes (cancelled), også blokkerte.",
    roles: ["koordinator"],
    input: enqueueInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isResult(port)) return port;
      // Pipelinen skriver utkastene til filer; de må inn i databasen før de kan bli oppgaver.
      const synced = await port.syncFromPipeline?.();
      if (synced && !synced.ok) return fail("unavailable", synced.message);
      const [index, reviews, unused] = await Promise.all([
        loadIndex(ports, port),
        activeReviews(ports),
        unusedDrafts(ports, synced),
      ]);
      const cancelled = await cancelUnusedDraftTasks(ports, unused);
      const underReview = new Set(reviews.map((task) => task.subjectId));
      const drafts = index.entries
        .filter(
          (entry) =>
            entry.role === "pending_draft" && !underReview.has(entry.id) && !unused.has(entry.id),
        )
        .sort((a, b) => a.name.localeCompare(b.name, "nb"));
      let created = 0;
      let considered = 0;
      for (const draft of drafts) {
        if (created >= input.limit) break;
        considered += 1;
        const result = await ports.queue.enqueue({
          kind: "review_ingredient",
          subjectType: "ingredient",
          subjectId: draft.id,
          subjectDetail: "",
          payload: describeDraft(draft),
          priority: 0,
          createdBy: caller.label,
        });
        if (result.created) created += 1;
      }
      return ok({
        pendingDrafts: drafts.length + underReview.size,
        awaitingReview: underReview.size,
        considered,
        created,
        alreadyQueued: considered - created,
        remaining: drafts.length - considered,
        cancelled,
        ...(synced
          ? {
              fromPipeline: {
                added: synced.added,
                conflicts: synced.conflicts,
                remaining: synced.remaining,
              },
            }
          : {}),
      });
    },
  };

  const candidatesInput = z.object({ ingredient: z.string().trim().min(1).max(200) }).strict();
  const candidates: ActionDefinition<typeof candidatesInput> = {
    name: "new_ingredient_candidates",
    description:
      "For et nytt ingrediensutkast (id, slug eller fil-id fra oppgavens payload): eksisterende ingredienser med samme navn (exactMatches – da er create_new ulovlig), nære treff rangert etter likhet (nearMatches, bare til vurdering; why sier om det er navnet, en felles orddel eller matvaren i Matvaretabellen som ligner) og om create_new er lov nå. canBeTarget sier om en ingrediens kan brukes som mål for merge/alias. Lista bygger på navn og fanger ikke alle synonymer: søk også med search, og med nutrition_candidates (lenderId viser at matvaren alt brukes av en ingrediens).",
    roles: ["les", "kunnskap", "kontroll", "koordinator"],
    input: candidatesInput,
    handler: async (ports, _caller, input) => {
      const port = portOrFail(ports);
      if (isResult(port)) return port;
      const [index, reviews] = await Promise.all([loadIndex(ports, port), activeReviews(ports)]);
      const draft = index.byLookup.get(input.ingredient);
      if (!draft) {
        return fail("not_found", `Fant ingen ingrediens «${input.ingredient}».`);
      }
      const proposals = reviews.flatMap((task) => toProposal(task) ?? []);
      const createCheck = checkChoice(index, draft, { choice: "create_new" }, proposals);
      return ok({
        draft: { ...describeDraft(draft), role: draft.role, decision: draft.decision },
        exactMatches: exactMatches(index, draft.name, draft.id),
        nearMatches: nearMatches(index, draft.name, {
          excludeId: draft.id,
          category: draft.category,
        }),
        createNewAllowed: createCheck.ok,
        ...(createCheck.ok ? {} : { createNewBlocked: createCheck.message }),
        awaitingReview: reviews.some((task) => task.subjectId === draft.id),
      });
    },
  };

  const decideInput = z
    .object({
      taskId: z.string().uuid(),
      claimToken: z.string().uuid(),
      choice: Choice,
      target: z.string().trim().min(1).max(200).optional(),
      alias: z.string().trim().min(1).max(200).optional(),
      category: IngredientCategory.optional(),
      rationale: z.string().trim().min(10).max(2000),
      attempts: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    })
    .strict()
    .refine((input) => input.alias === undefined || input.choice === "alias", {
      message: "alias kan bare oppgis sammen med choice=alias.",
      path: ["alias"],
    })
    .refine((input) => input.category === undefined || input.choice === "create_new", {
      message: "category kan bare oppgis sammen med choice=create_new.",
      path: ["category"],
    });
  const decide: ActionDefinition<typeof decideInput> = {
    name: "decide_new_ingredient",
    description:
      "Avgjør en review_ingredient-oppgave du har reservert: merge (utkastet er samme ingrediens som target), alias (samme som target, og navnet skal huskes som alias; alias er standard utkastets navn) eller create_new (en ny ingrediens). Er kategorien på utkastet feil eller «annet», oppgi riktig category sammen med create_new; se hvilken kategori lignende ingredienser har. Koden avviser create_new når navnet finnes fra før, og mål som ikke er godkjente ingredienser. Ingenting lagres ennå: valget går til uavhengig kontroll, og oppgaven leveres. Er du usikker (f.eks. ikke en ekte ingrediens, eller flere mulige mål), gi fra deg oppgaven med release_task (blocked) og forklar – den havner i avklaringskøen.",
    roles: ["kunnskap", "koordinator"],
    input: decideInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) =>
          candidate.kind === "review_ingredient" && candidate.subjectType === "ingredient",
        "Dette er ikke en review_ingredient-oppgave.",
      );
      if (isResult(task)) return task;

      const [index, reviews] = await Promise.all([loadIndex(ports, port), activeReviews(ports)]);
      const draft = index.byLookup.get(task.subjectId);
      if (!draft) return fail("not_found", "Utkastet finnes ikke lenger i databasen.");
      if (reviews.some((review) => review.subjectId === draft.id)) {
        return fail(
          "proposal_pending",
          "Et valg for dette utkastet venter allerede på kontroll. Lever oppgaven med complete_task.",
        );
      }
      const proposals = reviews.flatMap((review) => toProposal(review) ?? []);
      const check = checkChoice(index, draft, input, proposals);
      if (!check.ok) return fail(check.code, check.message, check.matches);

      if (input.category !== undefined && !isCategoryCorrection(draft.category, input.category)) {
        return fail(
          "invalid_category",
          `Utkastet har kategorien «${draft.category}». Kjøtt, fisk, egg og meieri kan ikke rettes til noe annet, fordi kategorien styrer allergener og dyrevelferd.`,
        );
      }

      const review = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "ingredient",
        subjectId: draft.id,
        subjectDetail: NEW_INGREDIENT_REVIEW_DETAIL,
        payload: {
          reviewWith: REVIEW_WITH,
          reviewTaskId: task.id,
          proposedBy: caller.label,
          ...describeDraft(draft),
          choice: input.choice,
          target: describeTarget(check.target),
          alias: check.alias,
          ...(input.category !== undefined ? { proposedCategory: input.category } : {}),
          rationale: input.rationale,
          exactMatches: exactMatches(index, draft.name, draft.id).map((m) => m.name),
          nearMatches: nearMatches(index, draft.name, {
            excludeId: draft.id,
            category: input.category ?? draft.category,
            limit: 5,
          }).map((m) => ({ name: m.name, slug: m.slug, why: m.why })),
        },
        priority: 0,
        createdBy: caller.label,
      });
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary: `Foreslått ${input.choice}${check.target ? ` → ${check.target.name}` : ""}; venter på kontroll.`,
        attempts: input.attempts,
        references: [],
        decision: {
          choice: input.choice,
          target: describeTarget(check.target),
          alias: check.alias,
          ...(input.category !== undefined ? { category: input.category } : {}),
          rationale: input.rationale,
        },
      });
      return ok({
        choice: input.choice,
        target: describeTarget(check.target),
        alias: check.alias,
        ...(input.category !== undefined ? { category: input.category } : {}),
        qualityCheckTaskId: review.task.id,
        completed: completed.ok,
      });
    },
  };

  const reviewInput = z
    .object({
      taskId: z.string().uuid(),
      claimToken: z.string().uuid(),
      verdict: z.enum(["approve", "reject"]),
      reason: z.string().trim().min(10).max(2000),
      block: z.boolean().default(false),
    })
    .strict()
    .refine((input) => !input.block || input.verdict === "reject", {
      message: "block kan bare brukes sammen med reject.",
      path: ["block"],
    });
  const review: ActionDefinition<typeof reviewInput> = {
    name: REVIEW_WITH,
    description:
      "Uavhengig kontroll av et valg for en ny ingrediens (kun kontrollør), i en quality_check-oppgave du har reservert (payload.reviewWith = review_new_ingredient). Sjekk valget mot new_ingredient_candidates og search, og kategorien (proposedCategory, ellers category). approve kjører dedup-reglene på nytt og lagrer beslutningen (og aliaset eller den foreslåtte kategorien). reject legger utkastet tilbake i køen med begrunnelsen din; med block=true venter det i avklaringskøen i stedet. Leverer kontrolloppgaven.",
    roles: ["kontroll"],
    input: reviewInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) =>
          candidate.kind === "quality_check" &&
          candidate.subjectType === "ingredient" &&
          candidate.subjectDetail === NEW_INGREDIENT_REVIEW_DETAIL &&
          candidate.payload.reviewWith === REVIEW_WITH,
        "Dette er ikke en kontrolloppgave for en ny ingrediens.",
      );
      if (isResult(task)) return task;
      const proposal = toProposal(task);
      if (!proposal) return fail("wrong_task", "Kontrolloppgaven mangler agentens valg.");
      const target =
        task.payload.target && typeof task.payload.target === "object"
          ? (task.payload.target as { id?: unknown }).id
          : undefined;

      let outcome: Record<string, unknown>;
      if (input.verdict === "approve") {
        const [index, reviews] = await Promise.all([loadIndex(ports, port), activeReviews(ports)]);
        const draft = index.byLookup.get(task.subjectId);
        if (!draft) return fail("not_found", "Utkastet finnes ikke lenger i databasen.");
        const expected = proposal.choice === "create_new" ? "approved_new" : "matched_existing";
        const targetEntry =
          typeof target === "string" ? (index.byLookup.get(target) ?? null) : null;
        // Et tidligere forsøk kan ha lagret beslutningen uten å rekke resten: fullfør det da i stedet
        // for å avvise (godkjenningen er idempotent).
        const alreadyRecorded =
          draft.decision !== null &&
          draft.decision.decision === expected &&
          (draft.decision.matchedIngredientId ?? null) === (targetEntry?.fixtureId ?? null);
        if (!alreadyRecorded) {
          // Deterministisk vinner ved samtidige forslag: bare forslag lagt inn FØR dette teller. Det
          // eldste godkjennes først; deretter stoppes de senere av at navnet finnes (duplicate_exists).
          const others = reviews
            .filter((other) => other.id !== task.id)
            .flatMap((other) => toProposal(other) ?? [])
            .filter((other) => isEarlier(other, proposal));
          const check = checkChoice(
            index,
            draft,
            {
              choice: proposal.choice,
              ...(typeof target === "string" ? { target } : {}),
              ...(proposal.alias ? { alias: proposal.alias } : {}),
            },
            others,
          );
          if (!check.ok) {
            return fail(
              check.code,
              `Valget holder ikke lenger: ${check.message} Underkjenn med reject og forklar.`,
              check.matches,
            );
          }
          const rationale =
            typeof task.payload.rationale === "string" ? task.payload.rationale : "";
          const recorded = await port.recordDecision({
            ingredientId: draft.fixtureId,
            decision: check.decision,
            matchedIngredientId: check.target?.fixtureId ?? null,
            notes: `${proposal.choice}: ${rationale} Kontroll: ${input.reason}`.slice(0, 4000),
            reviewedBy: `${String(task.payload.proposedBy ?? "agent")} (kontrollert av ${caller.label})`,
          });
          if (!recorded.ok) {
            return fail(
              recorded.code,
              "Utkastet ble vurdert av en redaktør mens kontrollen pågikk, så ingenting ble endret. Lever oppgaven med complete_task.",
              { existing: recorded.existing.decision },
            );
          }
        }
        // Aliaset legges til etter beslutningen (idempotent), så et nytt forsøk aldri stopper på sitt
        // eget alias.
        let aliasProblem: string | null = null;
        if (proposal.choice === "alias" && proposal.alias && targetEntry) {
          const added = await port.addAlias({
            ingredientId: targetEntry.id,
            alias: proposal.alias,
          });
          if (!added.ok) aliasProblem = added.message;
        }
        // Som aliaset: etter beslutningen, og et nytt forsøk endrer ikke en kategori som alt er lagret.
        const category = IngredientCategory.safeParse(task.payload.proposedCategory);
        const categoryStored =
          proposal.choice === "create_new" && category.success
            ? (
                await port.setCategory({
                  ingredientId: draft.fixtureId,
                  category: category.data,
                })
              ).stored
            : null;
        outcome = {
          verdict: "approve",
          decision: expected,
          alias: proposal.alias,
          ...(category.success ? { category: category.data, categoryStored } : {}),
          ...(aliasProblem ? { aliasProblem } : {}),
        };
      } else if (
        (await loadIndex(ports, port)).byLookup.get(task.subjectId)?.role !== "pending_draft"
      ) {
        // En redaktør har vurdert utkastet imens (eller det er borte): ingenting å legge i kø igjen.
        outcome = { verdict: "reject", requeued: false };
      } else {
        const blockDraft = input.block;
        const next = await ports.queue.enqueue({
          kind: "review_ingredient",
          subjectType: "ingredient",
          subjectId: task.subjectId,
          subjectDetail: "",
          payload: {
            id: task.subjectId,
            fixtureId: task.payload.fixtureId ?? null,
            slug: task.payload.slug ?? null,
            name: task.payload.name ?? null,
            category: task.payload.category ?? null,
            note: task.payload.note ?? null,
            rejected: {
              lookupKey: `${proposal.choice}${typeof target === "string" ? ` → ${String((task.payload.target as { name?: unknown }).name ?? target)}` : ""}`,
              choice: proposal.choice,
              target: task.payload.target ?? null,
              reason: input.reason,
            },
          },
          priority: 20,
          createdBy: caller.label,
          ...(blockDraft ? { blocked: { reason: BLOCKED_BY_REVIEW, note: input.reason } } : {}),
        });
        const blocked = blockDraft && next.task.status === "blocked";
        outcome = {
          verdict: "reject",
          ...(blocked ? { blocked: true, blockedTaskId: next.task.id } : {}),
          ...(blocked ? {} : { requeuedTaskId: next.task.id }),
        };
      }
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary:
          input.verdict === "approve"
            ? "Kontrollert og godkjent; beslutningen er lagret."
            : outcome.blocked
              ? "Underkjent og blokkert: utkastet venter på avklaring."
              : "Underkjent: utkastet er lagt tilbake i køen.",
        attempts: [],
        references: [],
        review: { ...outcome, reason: input.reason },
      });
      return ok({ ...outcome, completed: completed.ok });
    },
  };

  return [enqueue, candidates, decide, review] as unknown as ActionDefinition[];
}

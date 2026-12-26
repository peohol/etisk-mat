import { z } from "zod";
import {
  agentRejectionNotes,
  hasNoQuantities,
  RecipeRejectionReason,
  RECIPE_REJECTION_REASON_LABELS_NB,
  AGENT_DECIDABLE_CANDIDATE_STATUSES,
  type AgentDecidableCandidateStatus,
  type AgentTask,
} from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import { BLOCKED_BY_REVIEW } from "./clarification";
import type { AgentApiPorts } from "./ports";
import { CandidateScope, inScope, type RecipeIssueRecipe } from "./recipeIssues";
import { createTaskHolder, isActionResult, listActiveReviews, type TaskHelpers } from "./taskHold";

/**
 * Agentkontroll av oppskrifter som venter på vurdering (ADR 0187, adminavvikling trinn D).
 *
 * Publiseringsgaten er eneste vei til publisering: en oppskrift publiseres når problemene er løst
 * (trinn C) og en ny kjøring består gaten. Her avgjør agentene bare det gaten ikke kan: om en oppskrift
 * som står til vurdering (eller er holdt tilbake for tynt grunnlag) skal FORKASTES fordi den ikke kan
 * bli god nok. En kunnskapsagent foreslår med en fast grunn, koden sjekker det som kan sjekkes (ingen
 * mengder, duplikat), og ingenting lagres før en uavhengig kontrollør har godkjent. Da lagres
 * beslutningen i samme tabell som admin bruker (`recipe_review_decisions`), bare når oppskriften ikke
 * har en beslutning fra før, og en ny kjøring (`request_recipe_reruns`) gjør resten.
 */

/** En oppskrift en agent kan vurdere. */
export interface RecipeDecisionView {
  candidateId: string;
  recipeId: string | null;
  recipeTitle: string | null;
  status: AgentDecidableCandidateStatus;
  /** Hvorfor oppskriften står: gatens blokkere, eller grunnen til at den er holdt tilbake. */
  heldBecause: string[];
  notes: string[];
  skeptic: { status: string | null; requiredActions: string[]; findings: string[] };
  /** Åpne problemer: de agentene kan løse (trinn C), og resten (bl.a. datahull). */
  openIssues: { agentFixable: number; other: number };
  quantities: { lines: number; withQuantity: number };
  source: { title: string | null; url: string | null };
  /** Beslutning som alt er lagret (av redaktør eller agentkontroll), ennå ikke tatt i bruk. */
  decision: { decision: "approved" | "rejected"; reviewedBy: string | null } | null;
  rerunInProgress: boolean;
  /**
   * Løsninger (trinn C) som er lagret, men ikke innført ennå. Da gjelder ikke oppskriftsfila lenger, så
   * oppskriften avgjøres først etter neste kjøring.
   */
  unappliedResolutions: number;
  /** Fingeravtrykk av oppskriftens filer nå (oppskrift og problemliste). */
  fingerprint: string;
}

export interface RecipeDecisionDetail extends RecipeDecisionView {
  recipe: RecipeIssueRecipe | null;
  /** Kildens egne ingredienslinjer før standardisering, når de finnes. */
  sourceIngredientLines: string[];
}

export type RecipeDecisionRejection =
  "not_awaiting" | "already_decided" | "stale_proposal" | "rerun_in_progress" | "awaiting_rerun";

export interface RecipeDecisionPort {
  /** Oppskrifter som står til vurdering eller er holdt tilbake. */
  list(): Promise<RecipeDecisionView[]>;
  /** Én oppskrift med fingeravtrykket av filene, eller `null` når den ikke kan avgjøres. */
  get(candidateId: string): Promise<{ detail: RecipeDecisionDetail; fingerprint: string } | null>;
  /** En publisert oppskrift (duplikatsjekk), eller `null`. */
  publishedRecipe(recipeId: string): Promise<{ recipeId: string; title: string } | null>;
  /**
   * Lagrer forkastingen etter godkjent kontroll: bare når oppskriften fortsatt kan avgjøres, ikke har
   * en beslutning, ikke er låst av en kjøring, og filene er uendret (`fingerprint`).
   */
  recordRejection(input: {
    candidateId: string;
    notes: string;
    reviewedBy: string;
    fingerprint: string;
  }): Promise<{ ok: true } | { ok: false; code: RecipeDecisionRejection; message: string }>;
}

const SUBJECT_DETAIL = "recipe_decision";
const REVIEW_WITH = "review_recipe_decision";

const text = z.string().trim().min(1);

const Proposal = z.discriminatedUnion("verdict", [
  z.object({ verdict: z.literal("keep") }).strict(),
  z
    .object({
      verdict: z.literal("reject"),
      reason: RecipeRejectionReason,
      /** Den publiserte oppskriften det er duplikat av (bare for `duplicate`). */
      duplicateOfRecipeId: text.max(200).optional(),
    })
    .strict(),
]);
type Proposal = z.infer<typeof Proposal>;

/**
 * Oppskrifter en agent har vurdert til `keep`, med fingeravtrykket de ble vurdert på (siste vurdering
 * per oppskrift). En oppskrift som er beholdt, vurderes ikke igjen før filene endres (ny kjøring, nye
 * løsninger): ellers ville hver runde lagt den samme oppskriften i kø på nytt.
 */
async function keptFingerprints(ports: AgentApiPorts): Promise<Map<string, string>> {
  const pageSize = 200;
  const done: AgentTask[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await ports.queue.list({
      statuses: ["done"],
      kinds: ["review_recipe"],
      subjectDetails: [SUBJECT_DETAIL],
      limit: pageSize,
      offset,
    });
    done.push(...page);
    if (page.length < pageSize) break;
  }
  const latest = new Map<string, { at: string; fingerprint: string | null }>();
  for (const task of done) {
    const at = task.completedAt ?? task.updatedAt;
    const previous = latest.get(task.subjectId);
    if (previous && previous.at > at) continue;
    const kept = task.result?.keptAtFingerprint;
    latest.set(task.subjectId, { at, fingerprint: typeof kept === "string" ? kept : null });
  }
  return new Map(
    [...latest]
      .filter(
        (entry): entry is [string, { at: string; fingerprint: string }] =>
          entry[1].fingerprint !== null,
      )
      .map(([candidateId, entry]) => [candidateId, entry.fingerprint]),
  );
}

/** Er oppskriften beholdt (`keep`) på de samme filene som nå? */
function keptUnchanged(view: RecipeDecisionView, kept: Map<string, string>): boolean {
  return kept.get(view.candidateId) === view.fingerprint;
}

/**
 * Klar for vurdering: ingen beslutning, ingen kjøring som pågår, ikke beholdt på de samme filene, og
 * ingen problemer trinn C kan løse (trinn C går først).
 */
function readyForDecision(view: RecipeDecisionView, kept: Map<string, string>): boolean {
  return (
    view.decision === null &&
    !view.rerunInProgress &&
    view.unappliedResolutions === 0 &&
    !keptUnchanged(view, kept) &&
    (view.status === "blocked_on_ingredients" || view.openIssues.agentFixable === 0)
  );
}

export function recipeDecisionActions(helpers: TaskHelpers): ActionDefinition[] {
  const { ok, fail } = helpers;
  const holdTask = createTaskHolder(helpers);

  const portOrFail = (ports: AgentApiPorts): RecipeDecisionPort | ActionResult =>
    ports.recipeDecisions ??
    fail("unavailable", "Vurdering av oppskrifter er ikke tilgjengelig her.");
  const activeReviews = (ports: AgentApiPorts) =>
    listActiveReviews(ports, [SUBJECT_DETAIL], REVIEW_WITH);

  /** Sjekker en forkasting mot det koden kan se. Gir et feilsvar, eller null når den holder. */
  async function checkRejection(
    port: RecipeDecisionPort,
    detail: RecipeDecisionDetail,
    proposal: Extract<Proposal, { verdict: "reject" }>,
  ): Promise<ActionResult | null> {
    if (proposal.reason === "no_quantities") {
      const lines = detail.recipe?.ingredients ?? [];
      if (!hasNoQuantities(lines)) {
        return fail(
          "reason_not_supported",
          `Grunnen «${RECIPE_REJECTION_REASON_LABELS_NB.no_quantities}» krever at ingen ingredienslinje har mengde, men ${detail.quantities.withQuantity} av ${detail.quantities.lines} har det. Velg en annen grunn, eller la oppskriften stå (keep).`,
        );
      }
    }
    if (proposal.reason === "duplicate") {
      const target = proposal.duplicateOfRecipeId
        ? await port.publishedRecipe(proposal.duplicateOfRecipeId)
        : null;
      if (!target || target.recipeId === detail.recipeId) {
        return fail(
          "reason_not_supported",
          "Et duplikat må vise til en annen publisert oppskrift (duplicateOfRecipeId: id fra search eller recipe-…).",
        );
      }
    } else if (proposal.duplicateOfRecipeId) {
      return fail("invalid_input", "duplicateOfRecipeId brukes bare med grunnen duplicate.");
    }
    return null;
  }

  function requeue(
    ports: AgentApiPorts,
    createdBy: string,
    check: AgentTask,
    options: { reason: string; block?: boolean },
  ) {
    return ports.queue.enqueue({
      kind: "review_recipe",
      subjectType: "candidate",
      subjectId: check.subjectId,
      subjectDetail: SUBJECT_DETAIL,
      payload: {
        recipeTitle: check.payload.recipeTitle ?? null,
        rejected: { proposal: check.payload.proposal ?? null, reason: options.reason },
      },
      priority: 5,
      createdBy,
      ...(options.block ? { blocked: { reason: BLOCKED_BY_REVIEW, note: options.reason } } : {}),
    });
  }

  const listInput = z.object({}).strict();
  const list: ActionDefinition<typeof listInput> = {
    name: "list_recipe_decisions",
    description:
      "Oppskrifter som står til vurdering eller er holdt tilbake for tynt grunnlag, med hvorfor de står, åpne problemer, hvor mange linjer som har mengde, og om en beslutning eller et forslag alt finnes. readyForDecision er sann når trinn C ikke har noe å løse i oppskriften.",
    roles: ["les", "kunnskap", "kontroll", "koordinator"],
    input: listInput,
    handler: async (ports) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const [views, reviews, kept] = await Promise.all([
        port.list(),
        activeReviews(ports),
        keptFingerprints(ports),
      ]);
      const underReview = new Set(reviews.map((task) => task.subjectId));
      return ok({
        recipes: views.map((view) => ({
          ...view,
          readyForDecision: readyForDecision(view, kept),
          keptUnchanged: keptUnchanged(view, kept),
          awaitingReview: underReview.has(view.candidateId),
        })),
      });
    },
  };

  const enqueueInput = z
    .object({
      limit: z.number().int().min(1).max(100).default(20),
      statuses: z
        .array(z.enum(AGENT_DECIDABLE_CANDIDATE_STATUSES))
        .min(1)
        .default([...AGENT_DECIDABLE_CANDIDATE_STATUSES]),
      candidateIds: CandidateScope,
    })
    .strict();
  const enqueue: ActionDefinition<typeof enqueueInput> = {
    name: "enqueue_recipe_decision_tasks",
    description:
      "Legg oppskrifter som er klare for vurdering inn i køen som review_recipe-oppgaver (kun koordinator). Bare oppskrifter uten beslutning, uten kjøring som pågår, uten lagrede løsninger som ikke er innført, uten problemer trinn C kan løse, og som ikke er beholdt (keep) på de samme filene. statuses avgrenser til needs_review eller blocked_on_ingredients, candidateIds til disse oppskriftene. Idempotent.",
    roles: ["koordinator"],
    input: enqueueInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const [views, reviews, kept] = await Promise.all([
        port.list(),
        activeReviews(ports),
        keptFingerprints(ports),
      ]);
      const underReview = new Set(reviews.map((task) => task.subjectId));
      const ready = views.filter(
        (view) =>
          input.statuses.includes(view.status) &&
          inScope(view.candidateId, input.candidateIds) &&
          readyForDecision(view, kept) &&
          !underReview.has(view.candidateId),
      );
      let created = 0;
      for (const view of ready.slice(0, input.limit)) {
        const result = await ports.queue.enqueue({
          kind: "review_recipe",
          subjectType: "candidate",
          subjectId: view.candidateId,
          subjectDetail: SUBJECT_DETAIL,
          payload: { recipeTitle: view.recipeTitle, status: view.status },
          priority: 0,
          createdBy: caller.label,
        });
        if (result.created) created += 1;
      }
      return ok({
        ready: ready.length,
        created,
        alreadyQueued: Math.min(ready.length, input.limit) - created,
        notReady: views.length - ready.length,
      });
    },
  };

  const getInput = z.object({ candidateId: text.max(200) }).strict();
  const get: ActionDefinition<typeof getInput> = {
    name: "get_recipe_decision",
    description:
      "Én oppskrift som står til vurdering eller er holdt tilbake, med hele oppskriften, kildens egne ingredienslinjer, gatens grunner og skeptikerens funn. Bruk den før du foreslår noe.",
    roles: ["les", "kunnskap", "kontroll", "koordinator"],
    input: getInput,
    handler: async (ports, _caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const found = await port.get(input.candidateId);
      if (!found) {
        return fail("not_found", "Fant ingen oppskrift til vurdering med denne id-en.");
      }
      const kept = await keptFingerprints(ports);
      return ok({
        ...found.detail,
        readyForDecision: readyForDecision(found.detail, kept),
        keptUnchanged: keptUnchanged(found.detail, kept),
      });
    },
  };

  const proposeInput = z
    .object({
      taskId: z.string().uuid(),
      claimToken: z.string().uuid(),
      proposal: Proposal,
      rationale: z.string().trim().min(10).max(2000),
      attempts: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    })
    .strict();
  const propose: ActionDefinition<typeof proposeInput> = {
    name: "propose_recipe_decision",
    description:
      "Vurder en review_recipe-oppgave du har reservert. keep: oppskriften kan bli god nok (problemene løses i trinn C, data fylles, eller den trenger et menneskelig valg) – ingenting endres, oppgaven leveres, og oppskriften vurderes ikke igjen før filene endres. reject: oppskriften forkastes, med en fast grunn: no_quantities (kilden oppgir ingen mengder; koden sjekker at ingen linje har mengde), duplicate (samme rett er publisert; duplicateOfRecipeId), not_a_recipe, source_unusable eller unsuitable. Begrunn med det du så i kilden. Ingenting lagres før uavhengig kontroll. Publisering skjer bare gjennom gaten; mener du oppskriften bør publiseres tross gatens grunner, er det et spørsmål til redaksjonen (raise_clarification).",
    roles: ["kunnskap", "koordinator"],
    input: proposeInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) => candidate.kind === "review_recipe" && candidate.subjectType === "candidate",
        "Dette er ikke en review_recipe-oppgave.",
      );
      if (isActionResult(task)) return task;
      const found = await port.get(task.subjectId);
      if (!found || found.detail.decision !== null) {
        const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
          summary: "Oppskriften står ikke lenger til vurdering, eller er alt avgjort.",
          attempts: input.attempts,
          references: [],
        });
        return ok({ verdict: "not_awaiting", completed: completed.ok });
      }
      if (found.detail.unappliedResolutions > 0) {
        return fail(
          "awaiting_rerun",
          "Oppskriften har lagrede løsninger som ikke er innført ennå, så fila gjelder ikke lenger. Gi fra deg oppgaven med release_task (not_attempted); den avgjøres etter neste kjøring.",
        );
      }
      if (found.detail.rerunInProgress) {
        return fail(
          "rerun_in_progress",
          "Oppskriften er sendt til en ny kjøring som ikke er ferdig. Gi fra deg oppgaven med release_task (not_attempted).",
        );
      }
      if (input.proposal.verdict === "keep") {
        const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
          summary: "Beholdes: oppskriften kan bli god nok.",
          attempts: input.attempts,
          references: [],
          decision: { proposal: input.proposal, rationale: input.rationale },
          // Oppskriften vurderes ikke igjen før filene endres (ny kjøring eller nye løsninger).
          keptAtFingerprint: found.fingerprint,
        });
        return ok({ verdict: "keep", completed: completed.ok });
      }
      const wrong = await checkRejection(port, found.detail, input.proposal);
      if (wrong) return wrong;
      const reviews = await activeReviews(ports);
      if (reviews.some((review) => review.subjectId === task.subjectId)) {
        return fail(
          "proposal_pending",
          "Et forslag for denne oppskriften venter allerede på kontroll. Lever oppgaven med complete_task.",
        );
      }
      const review = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "candidate",
        subjectId: task.subjectId,
        subjectDetail: SUBJECT_DETAIL,
        payload: {
          reviewWith: REVIEW_WITH,
          decisionTaskId: task.id,
          proposedBy: caller.label,
          recipeTitle: found.detail.recipeTitle,
          status: found.detail.status,
          proposal: input.proposal,
          reasonLabel: RECIPE_REJECTION_REASON_LABELS_NB[input.proposal.reason],
          rationale: input.rationale,
          quantities: found.detail.quantities,
          fingerprint: found.fingerprint,
        },
        priority: 5,
        createdBy: caller.label,
      });
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary: "Foreslått forkastet; venter på kontroll.",
        attempts: input.attempts,
        references: [],
        decision: { proposal: input.proposal, rationale: input.rationale },
      });
      return ok({
        verdict: "reject",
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
      "Uavhengig kontroll av et forslag om å forkaste en oppskrift (kun kontrollør), i en quality_check-oppgave du har reservert (payload.reviewWith = review_recipe_decision). Les oppskriften og kilden med get_recipe_decision. approve lagrer forkastingen (bare hvis oppskriften ikke er avgjort og er uendret); koordinatoren ber om ny kjøring med request_recipe_reruns etter runden. reject legger oppskriften tilbake i køen med begrunnelsen din; med block=true venter den i avklaringskøen i stedet. Leverer kontrolloppgaven.",
    roles: ["kontroll"],
    input: reviewInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        (candidate) =>
          candidate.kind === "quality_check" &&
          candidate.subjectType === "candidate" &&
          candidate.payload.reviewWith === REVIEW_WITH,
        "Dette er ikke en kontrolloppgave for vurdering av en oppskrift.",
      );
      if (isActionResult(task)) return task;
      const proposal = Proposal.safeParse(task.payload.proposal);
      if (!proposal.success || proposal.data.verdict !== "reject") {
        return fail("wrong_task", "Kontrolloppgaven mangler agentens forslag.");
      }

      let outcome: Record<string, unknown>;
      if (input.verdict === "approve") {
        // Kontrollen sjekker grunnen på nytt mot dagens oppskrift: den kan ha endret seg siden forslaget.
        const found = await port.get(task.subjectId);
        const wrong = found ? await checkRejection(port, found.detail, proposal.data) : null;
        const recorded = wrong
          ? {
              ok: false as const,
              code: "stale_proposal" as const,
              message: "Grunnen stemmer ikke lenger med oppskriften.",
            }
          : await port.recordRejection({
              candidateId: task.subjectId,
              reviewedBy: `${String(task.payload.proposedBy ?? "agent")} (kontrollert av ${caller.label})`,
              notes: agentRejectionNotes({
                reason: proposal.data.reason,
                rationale: typeof task.payload.rationale === "string" ? task.payload.rationale : "",
                review: input.reason,
                ...(proposal.data.duplicateOfRecipeId
                  ? { duplicateOf: proposal.data.duplicateOfRecipeId }
                  : {}),
              }),
              fingerprint:
                typeof task.payload.fingerprint === "string" ? task.payload.fingerprint : "",
            });
        if (!recorded.ok && recorded.code === "stale_proposal") {
          const next = await requeue(ports, caller.label, task, { reason: recorded.message });
          outcome = { verdict: "stale", requeuedTaskId: next.task.id, message: recorded.message };
        } else if (!recorded.ok) {
          // Avgjort imens, ikke lenger til vurdering, eller en kjøring pågår: ingenting å gjøre her.
          outcome = { verdict: "stale", code: recorded.code, message: recorded.message };
        } else {
          outcome = { verdict: "approve", awaitingRerun: true };
        }
      } else {
        const next = await requeue(ports, caller.label, task, {
          reason: input.reason,
          block: input.block,
        });
        const blocked = input.block && next.task.status === "blocked";
        outcome = {
          verdict: "reject",
          ...(blocked ? { blocked: true, blockedTaskId: next.task.id } : {}),
          ...(blocked ? {} : { requeuedTaskId: next.task.id }),
        };
      }
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary:
          outcome.verdict === "approve"
            ? "Kontrollert og godkjent; oppskriften er forkastet ved neste kjøring."
            : outcome.verdict === "stale"
              ? "Ikke lagret: oppskriften er endret eller avgjort."
              : outcome.blocked
                ? "Underkjent og blokkert: oppskriften venter på avklaring."
                : "Underkjent: oppskriften er lagt tilbake i køen.",
        attempts: [],
        references: [],
        review: { ...outcome, reason: input.reason },
      });
      return ok({ ...outcome, completed: completed.ok });
    },
  };

  return [list, enqueue, get, propose, review] as unknown as ActionDefinition[];
}

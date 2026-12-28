import { z } from "zod";
import type { AgentTask, Ingredient, MassFields } from "@etisk-mat/domain";
import { nutritionSnapshotFoodId } from "@etisk-mat/matvaretabellen";
import type { ActionDefinition, ActionResult } from "./actions";
import { decidedRulesGranting } from "./clarification";
import type { AgentApiPorts } from "./ports";
import { createTaskHolder, isActionResult, type TaskHelpers } from "./taskHold";

/**
 * Lånt vekt fra en lignende matvare (ADR 0184 pkt. 15, #723). Mangler en ingrediens vekt per volum, stykk
 * eller skive (#922) i en godkjent kilde, foreslår en agent en matvare i Matvaretabellen med samme form og oppdeling.
 * Koden leser vekten av matvarens porsjonsmål; agenten oppgir aldri tall. Ingenting lagres før en uavhengig
 * kontroll har godkjent valget. Bare vekten lånes, og ingrediensens egen vekt går alltid foran.
 */

/** Vekt per volum (dl, ss, ts), per helt stykk eller per skive. Vekten av andre deler («fedd») kan ikke lånes. */
export const WeightMeasure = z.enum(["volume", "piece", "slice"]);
export type WeightMeasure = z.infer<typeof WeightMeasure>;

/** Vektene som kan lånes: de som vises med kilde på ingrediensen. */
export type BorrowableWeights = MassFields;

/** Lånet slik det blir: matvaren, og bare vektene ingrediensen ikke har fra før. */
export interface BorrowedWeightProposal {
  ingredient: Pick<Ingredient, "id" | "slug"> & { name: string };
  foodId: string;
  foodName: string;
  weights: BorrowableWeights;
  /** Målene vektene er lest av («1 dl = 55 g»). */
  basis: string[];
}

type Rejection = {
  ok: false;
  code: "not_found" | "invalid_lookup" | "already_covered" | "stale_proposal" | "unavailable";
  message: string;
};

export interface BorrowedWeightRequest {
  /** Id eller slug. */
  ingredient: string;
  measure: WeightMeasure;
  foodId: string;
}

export interface BorrowedWeightPort {
  /** Henter matvaren og regner ut hva ingrediensen ville lånt. Lagrer ingenting. */
  preview(
    request: BorrowedWeightRequest,
  ): Promise<{ ok: true; proposal: BorrowedWeightProposal } | Rejection>;
  /**
   * Lagrer lånet etter godkjent kontroll, men bare når det fortsatt gir akkurat vektene som ble kontrollert
   * (`expected`); ellers `stale_proposal`.
   */
  store(
    request: BorrowedWeightRequest & {
      expected: BorrowableWeights;
      rationale: string;
      createdBy: string;
    },
  ): Promise<{ ok: true } | Rejection>;
}

const REVIEW_WITH = "review_borrowed_weight";

/** Det kontrolloppgaven må ha for at lånet kan lagres. */
const ReviewPayload = z.object({
  reviewWith: z.literal(REVIEW_WITH),
  measure: WeightMeasure,
  foodId: z.string(),
  weights: z
    .object({
      densityGramPerMl: z.number().positive(),
      gramPerPiece: z.number().positive(),
      gramPerCountedUnit: z.record(z.string(), z.number().positive()),
    })
    .partial()
    .strict(),
  rationale: z.string(),
  proposedBy: z.string(),
});

/** Venter denne oppgaven på kontroll av en lånt vekt? */
export const isBorrowedWeightReview = (task: AgentTask) =>
  task.kind === "quality_check" && task.payload.reviewWith === REVIEW_WITH;

export function borrowedWeightActions(helpers: TaskHelpers): ActionDefinition[] {
  const { ok, fail } = helpers;
  const holdTask = createTaskHolder(helpers);
  const portOrFail = (ports: AgentApiPorts): BorrowedWeightPort | ActionResult =>
    ports.borrowedWeights ?? fail("unavailable", "Lån av vekt er ikke tilgjengelig her.");

  const proposeInput = z
    .object({
      ingredient: z.string().trim().min(1).max(200),
      measure: WeightMeasure,
      lookupKey: z.string().trim().min(1).max(100),
      rationale: z.string().trim().min(10).max(1500),
    })
    .strict();
  const propose: ActionDefinition<typeof proposeInput> = {
    name: "propose_borrowed_weight",
    description:
      "Foreslå at en ingrediens uten vekt per volum (measure: volume, for ts/ss/dl/ml), per helt stykk (measure: piece) eller per skive (measure: slice) låner vekten fra en lignende matvare i Matvaretabellen. En skive lånes bare fra en vare som deles i like store skiver, som et brød fra et lignende brød, og et helt stykke er aldri det samme som en skive. Vekten av andre deler, som et fedd, kan ikke lånes. Krever en avgjort regel med grants borrow_weight. Velg en matvare med samme form og oppdeling (hakket hvitløk fra hakket løk), og finn den med nutrition_candidates: portions viser hvilke mål den har vekt for. lookupKey er «mvt:<matvarekode>». Koden leser tallet; du oppgir aldri tall. Bare vekten lånes, ikke næring, klima eller pris, og har ingrediensen en egen vekt, gjelder den. Vekten gjelder ingrediensen i alle oppskrifter, så skriv i rationale hvorfor formen passer også der, og hvilke andre matvarer du vurderte. Ingenting lagres før uavhengig kontroll. Venter en resolve_recipe_issue-oppgave på vekten, gi den fra deg med release_task (blocked); den åpnes igjen når linjen har fått vekt.",
    roles: ["kunnskap", "koordinator"],
    input: proposeInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const foodId = nutritionSnapshotFoodId(input.lookupKey);
      if (foodId === null) {
        return fail(
          "invalid_lookup",
          "lookupKey må være «mvt:<matvarekode>», f.eks. «mvt:06.042».",
        );
      }
      const { measure } = input;
      const found = await port.preview({ ingredient: input.ingredient, measure, foodId });
      if (!found.ok) return fail(found.code, found.message);
      const { ingredient, ...proposal } = found.proposal;
      const [rule] = await decidedRulesGranting(
        ports,
        "borrow_weight",
        ingredient.id,
        "resolve_recipe_issue",
      );
      if (!rule) {
        return fail(
          "no_rule",
          "Ingen avgjort regel fra redaksjonen gir lov til å låne vekten for denne ingrediensen (grants borrow_weight).",
        );
      }
      const { created, task } = await ports.queue.enqueue({
        kind: "quality_check",
        subjectType: "ingredient",
        subjectId: ingredient.id,
        subjectDetail: `${measure}_weight`,
        payload: {
          reviewWith: REVIEW_WITH,
          name: ingredient.name,
          slug: ingredient.slug,
          measure,
          ...proposal,
          grantingRule: { id: rule.id, title: rule.title, answer: rule.answer },
          rationale: input.rationale,
          proposedBy: caller.label,
        },
        priority: 0,
        createdBy: caller.label,
      });
      if (!created) {
        return fail(
          "proposal_pending",
          "Et forslag om lånt vekt for denne ingrediensen venter allerede på kontroll.",
        );
      }
      return ok({ ingredient, measure, ...proposal, qualityCheckTaskId: task.id });
    },
  };

  const reviewInput = z
    .object({
      taskId: z.string().uuid(),
      claimToken: z.string().uuid(),
      verdict: z.enum(["approve", "reject"]),
      reason: z.string().trim().min(10).max(2000),
    })
    .strict();
  const review: ActionDefinition<typeof reviewInput> = {
    name: REVIEW_WITH,
    description:
      "Uavhengig kontroll av et forslag om lånt vekt (kun kontrollør), i en quality_check-oppgave du har reservert (payload.reviewWith = review_borrowed_weight). Søk selv med nutrition_candidates før du leser begrunnelsen: har ingrediensen en egen vekt i Matvaretabellen, eller passer en annen matvare bedre? Sjekk at matvaren har samme form og oppdeling som ingrediensen slik oppskriftene bruker den, og at vekten i payload.weights er rimelig (payload.basis viser målet). approve lagrer vekten, merket som stedfortreder, og den gjelder i alle oppskrifter. reject lagrer ingenting; en oppskriftsoppgave som venter på vekten, blir da stående blokkert til koordinatoren svarer på den. Leverer kontrolloppgaven.",
    roles: ["kontroll"],
    input: reviewInput,
    handler: async (ports, caller, input) => {
      const port = portOrFail(ports);
      if (isActionResult(port)) return port;
      const task = await holdTask(
        ports,
        caller,
        input,
        isBorrowedWeightReview,
        "Dette er ikke en kontrolloppgave for en lånt vekt.",
      );
      if (isActionResult(task)) return task;
      const payload = ReviewPayload.safeParse(task.payload);
      if (!payload.success) return fail("wrong_task", "Kontrolloppgaven mangler forslaget.");
      const { measure, foodId, weights, rationale, proposedBy } = payload.data;

      let verdict: "approve" | "reject" | "stale" = input.verdict;
      let reason = input.reason;
      if (input.verdict === "approve") {
        const stored = await port.store({
          ingredient: task.subjectId,
          measure,
          foodId,
          expected: weights,
          rationale: `${rationale} Kontroll: ${input.reason}`.slice(0, 2000),
          createdBy: `${proposedBy} (kontrollert av ${caller.label})`.slice(0, 200),
        });
        if (!stored.ok && stored.code === "unavailable") return fail(stored.code, stored.message);
        if (!stored.ok) {
          verdict = "stale";
          reason = stored.message;
        }
      }
      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary: {
          approve: "Kontrollert og godkjent; den lånte vekten er lagret.",
          reject: "Underkjent: ingen vekt er lagret.",
          stale: "Utdatert: grunnlaget er endret, så ingen vekt er lagret.",
        }[verdict],
        attempts: [],
        references: [],
        review: { verdict, reason },
      });
      return ok({ verdict, reason, completed: completed.ok });
    },
  };

  return [propose, review] as unknown as ActionDefinition[];
}

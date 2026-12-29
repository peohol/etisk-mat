import { z } from "zod";
import {
  GapNotApplicableRationale,
  GapNotApplicableReason,
  IngredientGapDimension,
  type AgentTask,
  type GapNotApplicableMark,
} from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import type { AgentApiPorts, OpenGap, QueueOutcome } from "./ports";
import { listAllTasks } from "./taskHold";

/**
 * «Ikke aktuelt» for datahull (ADR 0178). Et hull agenter ikke kan fylle (ærlig hull, ikke-kvalifisert
 * ingrediens eller en dimensjon agenter ikke fyller ennå) kan merkes som «ikke aktuelt» med begrunnelse.
 * Merkingen venter på uavhengig kontroll (`review_not_applicable`), og `list_gaps` skiller den fra hull
 * som fortsatt venter. Godkjent teller den som dekket med bidrag 0 i summene for energi, næring, klima og pris
 * (ADR 20261214-0rc7, #884). Den endrer aldri skårene.
 */

/** Hva merkingen betyr og når den kan brukes: samme ord til den som merker og den som kontrollerer. */
const NOT_APPLICABLE_RULE =
  "Når merkingen er godkjent, teller ingrediensen som bidrag 0 i energi, næring, klima og pris, og summen vises som fullstendig. Næring for sauser og smakstilsetninger teller bare slik opptil 1 ss per oppskrift; over det vises næringen som ufullstendig. Merkingen kan derfor bare brukes når bidraget er null eller ubetydelig i ALLE oppskrifter ingrediensen brukes i. At data mangler eller ikke finnes i kildene, er ikke grunn nok: da skal hullet stå åpent.";

export type NotApplicableChangeOutcome =
  | { ok: true; mark: GapNotApplicableMark | null }
  | { ok: false; code: "changed_since_mark" | "unavailable" | "error"; message: string };

export interface NotApplicablePort {
  list(): Promise<GapNotApplicableMark[]>;
  /** Oppretter merkingen (venter på kontroll). Finnes en fra før, returneres den uendret. */
  mark(input: {
    ingredientId: string;
    dimension: IngredientGapDimension;
    reason: GapNotApplicableReason;
    rationale: string;
    markedBy: string;
    markedByKeyId: string;
  }): Promise<{ created: boolean; mark: GapNotApplicableMark }>;
  /** Godkjenner – bare når merkingen fortsatt venter og har samme begrunnelse som ble kontrollert. */
  approve(input: {
    ingredientId: string;
    dimension: IngredientGapDimension;
    rationale: string;
    reviewedBy: string;
    reviewNote: string;
  }): Promise<NotApplicableChangeOutcome>;
  /** Fjerner – bare når merkingen fortsatt venter og har samme begrunnelse som ble kontrollert. */
  remove(input: {
    ingredientId: string;
    dimension: IngredientGapDimension;
    rationale: string;
  }): Promise<NotApplicableChangeOutcome>;
}

/**
 * Hullets tilstand slik agentene ser den:
 * - `fillable`: en agent kan fylle det (`fill_gap`).
 * - `needs_human`: agenter kan ikke fylle det; et menneske avgjør, eller det kan merkes «ikke aktuelt».
 * - `awaiting_review`: merket «ikke aktuelt», venter på kontroll.
 * - `not_applicable`: merkingen er godkjent; hullet er ikke arbeid som venter.
 */
export const GapState = z.enum(["fillable", "needs_human", "awaiting_review", "not_applicable"]);
export type GapState = z.infer<typeof GapState>;
export const DEFAULT_LISTED_GAP_STATES: readonly GapState[] = [
  "fillable",
  "needs_human",
  "awaiting_review",
];

export function gapKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}

export async function loadMarksByGap(
  ports: AgentApiPorts,
  gaps: readonly OpenGap[],
): Promise<Map<string, GapNotApplicableMark>> {
  let marks: GapNotApplicableMark[] = [];
  try {
    marks = ports.notApplicable ? await ports.notApplicable.list() : [];
  } catch {
    // Merkingene er tilleggsinformasjon: kan de ikke leses (f.eks. før migrasjonen er kjørt), vises
    // hullene som før i stedet for at hele oversikten feiler. Merkede hull er aldri fyllbare uansett.
  }
  // En godkjent merking lukker ikke hullet når en oppskrift bruker mer enn den dekker (#938).
  const reopened = new Set(
    gaps
      .filter((gap) => gap.openInRecipes !== undefined)
      .map((gap) => gapKey(gap.ingredientId, gap.dimension)),
  );
  return new Map(
    marks
      .map((mark) => [gapKey(mark.ingredientId, mark.dimension), mark] as const)
      .filter(([key, mark]) => mark.status !== "approved" || !reopened.has(key)),
  );
}

/**
 * Avbryter ledige `fill_gap`-oppgaver der hullet er borte (fylt på annen vei, eller ingrediensen er ikke
 * lenger i bruk) eller godkjent som «ikke aktuelt». Ellers blir de liggende i køen. Reserverte oppgaver
 * leverer agenten selv, og blokkerte venter på et svar, så de røres ikke. Kommer hullet tilbake, lages en ny
 * oppgave. Returnerer hvor mange som ble avbrutt.
 */
export async function cancelTasksWithoutGap(
  ports: AgentApiPorts,
  dimensions: readonly string[],
  gaps: readonly OpenGap[],
  marks: ReadonlyMap<string, GapNotApplicableMark>,
): Promise<number> {
  const stillOpen = new Set(
    gaps
      .map((gap) => gapKey(gap.ingredientId, gap.dimension))
      .filter((key) => marks.get(key)?.status !== "approved"),
  );
  const pending = await listAllTasks(ports, {
    statuses: ["pending"],
    kinds: ["fill_gap"],
    subjectDetails: [...dimensions],
  });
  let cancelled = 0;
  for (const task of pending) {
    if (task.subjectType !== "ingredient") continue;
    if (stillOpen.has(gapKey(task.subjectId, task.subjectDetail))) continue;
    cancelled += await ports.queue.cancelSubject({
      kind: task.kind,
      subjectType: task.subjectType,
      subjectId: task.subjectId,
      subjectDetail: task.subjectDetail,
      reason: "Hullet finnes ikke lenger, så det er ingenting å fylle.",
    });
  }
  return cancelled;
}

/** Tilstand + forklaring for ett hull. En merking går foran alt annet, så hullet ikke tas opp igjen. */
export function describeGapState(whyNot: string | null, mark: GapNotApplicableMark | undefined) {
  if (mark) {
    const approved = mark.status === "approved";
    return {
      state: (approved ? "not_applicable" : "awaiting_review") satisfies GapState,
      agentCanFill: false,
      whyNot: approved
        ? "Godkjent som ikke aktuelt."
        : "Merket som ikke aktuelt; venter på kontroll.",
      notApplicable: {
        reason: mark.reason,
        rationale: mark.rationale,
        status: mark.status,
        markedBy: mark.markedBy,
        markedAt: mark.markedAt,
        reviewedBy: mark.reviewedBy,
        reviewedAt: mark.reviewedAt,
      },
    };
  }
  return whyNot === null
    ? { state: "fillable" satisfies GapState, agentCanFill: true }
    : { state: "needs_human" satisfies GapState, agentCanFill: false, whyNot };
}

/** Kontrolloppgavene for merkinger skilles fra fyllkontroller på `subjectDetail`. */
const REVIEW_DETAIL_SUFFIX = ":not_applicable";
const reviewDetail = (dimension: string) => `${dimension}${REVIEW_DETAIL_SUFFIX}`;
function reviewedDimension(task: AgentTask): IngredientGapDimension | null {
  if (task.kind !== "quality_check" || task.subjectType !== "ingredient") return null;
  if (!task.subjectDetail.endsWith(REVIEW_DETAIL_SUFFIX)) return null;
  const parsed = IngredientGapDimension.safeParse(
    task.subjectDetail.slice(0, -REVIEW_DETAIL_SUFFIX.length),
  );
  return parsed.success ? parsed.data : null;
}

const LEASE_SECONDS = 900;

/** Bestiller (idempotent) uavhengig kontroll av en ventende merking. */
function orderReview(
  ports: AgentApiPorts,
  createdBy: string,
  mark: GapNotApplicableMark,
  names: { name: string; slug: string },
) {
  return ports.queue.enqueue({
    kind: "quality_check",
    subjectType: "ingredient",
    subjectId: mark.ingredientId,
    subjectDetail: reviewDetail(mark.dimension),
    payload: {
      reviewWith: "review_not_applicable",
      ...names,
      dimension: mark.dimension,
      reason: mark.reason,
      rationale: mark.rationale,
      markedBy: mark.markedBy,
    },
    priority: 0,
    createdBy,
  });
}

interface Kit {
  /** Samme regel som `list_gaps`: hvorfor agenter ikke kan fylle hullet, eller null. */
  blockedReason: (gap: OpenGap) => string | null;
  fail: (code: string, message: string, details?: unknown) => ActionResult;
  ok: (data: unknown) => ActionResult;
  fromQueue: <T>(outcome: QueueOutcome<T>, map: (value: T) => unknown) => ActionResult;
}

/**
 * Handlingene, bygd med handlingslistens egne hjelpere (injisert for å unngå en sirkulær import).
 * Typet løst her; `ACTIONS` validerer input med skjemaene før handleren kalles.
 */
export function notApplicableActions(kit: Kit): ActionDefinition[] {
  const { fail, ok } = kit;

  const markInput = z
    .object({
      ingredient: z.string().trim().min(1).max(200),
      dimension: IngredientGapDimension,
      reason: GapNotApplicableReason,
      rationale: GapNotApplicableRationale,
    })
    .strict();

  const reviewInput = z
    .object({
      taskId: z.string().uuid(),
      claimToken: z.string().uuid(),
      verdict: z.enum(["approve", "reject"]),
      reason: z.string().trim().min(10).max(2000),
    })
    .strict();

  const mark: ActionDefinition<typeof markInput> = {
    name: "mark_not_applicable",
    description: `Merk et åpent hull som «ikke aktuelt» (f.eks. dyrevelferd for vann, klima for salt i spormengder). ${NOT_APPLICABLE_RULE} Bare for hull med agentCanFill=false, eller når en avgjort regel i rules sier at slike hull er «ikke aktuelt» (følg regelens vilkår); kan hullet fylles og ingen regel gjelder, fyll det i stedet. reason: not_relevant (dimensjonen gjelder ikke) eller negligible (brukes bare i ubetydelige mengder). Begrunn konkret hvorfor bidraget er null eller ubetydelig. En uavhengig kontrollør godkjenner eller forkaster merkingen.`,
    roles: ["kunnskap", "koordinator"],
    input: markInput,
    handler: async (ports, caller, input) => {
      if (!ports.gaps || !ports.notApplicable) {
        return fail("unavailable", "Hull-oversikten er ikke tilgjengelig her.");
      }
      const gap = (await ports.gaps.listOpenGaps()).find(
        (candidate) =>
          candidate.dimension === input.dimension &&
          (candidate.ingredientId === input.ingredient || candidate.slug === input.ingredient),
      );
      if (!gap) {
        return fail(
          "not_found",
          "Fant ikke dette hullet blant de åpne. Bruk slug og dimensjon fra list_gaps; et hull som alt er fylt, trenger ingen merking.",
        );
      }
      if (kit.blockedReason(gap) === null && gap.notApplicableAllowed !== true) {
        return fail(
          "fillable",
          "Dette hullet kan fylles av agenter. Fyll det med fill_gap i stedet for å merke det som ikke aktuelt.",
        );
      }
      if (gap.openInRecipes !== undefined) {
        return fail(
          "above_taste_amount",
          `Merkingen er alt godkjent, men dekker bare opptil 1 ss per oppskrift, og ${gap.openInRecipes.map((title) => `«${title}»`).join(", ")} bruker mer. Der må næringen fylles med fill_gap.`,
        );
      }
      const { created, mark: stored } = await ports.notApplicable.mark({
        ingredientId: gap.ingredientId,
        dimension: gap.dimension,
        reason: input.reason,
        rationale: input.rationale,
        markedBy: caller.label,
        markedByKeyId: caller.keyId,
      });
      if (!created && stored.status === "approved") {
        return ok({
          created: false,
          mark: stored,
          note: "Hullet er alt godkjent som ikke aktuelt.",
        });
      }
      // Kontroll bestilles også når merkingen fantes fra før (idempotent), så den aldri står ukontrollert.
      const review = await orderReview(ports, caller.label, stored, {
        name: gap.name,
        slug: gap.slug,
      });
      return ok({
        created,
        mark: stored,
        qualityCheckTaskId: review.task.id,
        ...(created
          ? {}
          : { note: "Hullet var alt merket; den eksisterende merkingen venter på kontroll." }),
      });
    },
  };

  const review: ActionDefinition<typeof reviewInput> = {
    name: "review_not_applicable",
    description: `Uavhengig kontroll av en «ikke aktuelt»-merking (kun kontrollør), i en quality_check-oppgave du har reservert (payload.reviewWith = review_not_applicable). ${NOT_APPLICABLE_RULE} Forkast merkingen når vilkåret ikke er oppfylt. approve godkjenner, så hullet ikke lenger regnes som ventende arbeid. reject fjerner merkingen, så hullet står åpent igjen. Begrunn i reason. Leverer kontrolloppgaven.`,
    roles: ["kontroll"],
    input: reviewInput,
    handler: async (ports, caller, input) => {
      if (!ports.notApplicable) {
        return fail("unavailable", "Merkingene er ikke tilgjengelige her.");
      }
      const task = await ports.queue.get(input.taskId);
      if (!task) return fail("not_found", "Fant ingen oppgave med denne id-en.");
      const dimension = reviewedDimension(task);
      if (!dimension) {
        return fail(
          "wrong_task",
          "Dette er ikke en kontrolloppgave for en «ikke aktuelt»-merking. Bruk review_fill for fyllinger.",
        );
      }
      const rationale = task.payload.rationale;
      if (typeof rationale !== "string") {
        return fail(
          "unknown_origin",
          "Kontrolloppgaven mangler begrunnelsen som ble merket. Gi fra deg oppgaven med release_task (blocked).",
        );
      }
      const held = await ports.queue.heartbeat(
        caller.keyId,
        input.taskId,
        input.claimToken,
        LEASE_SECONDS,
      );
      if (!held.ok) return kit.fromQueue(held, () => null);

      const target = { ingredientId: task.subjectId, dimension, rationale };
      const changed =
        input.verdict === "approve"
          ? await ports.notApplicable.approve({
              ...target,
              reviewedBy: caller.label,
              reviewNote: input.reason,
            })
          : await ports.notApplicable.remove(target);
      if (!changed.ok) return fail(changed.code, changed.message);

      const completed = await ports.queue.complete(caller.keyId, input.taskId, input.claimToken, {
        summary:
          input.verdict === "approve"
            ? "Kontrollert: godkjent som ikke aktuelt."
            : "Underkjent: merkingen er fjernet, og hullet står åpent igjen.",
        attempts: [],
        references: [],
        review: { verdict: input.verdict, reason: input.reason, notApplicable: true },
      });
      // En ny merking kan ha kommet mellom fjerningen og leveringen; da ble kontrollbestillingen
      // slått sammen med denne (fortsatt aktive) oppgaven. Nå som den er levert, bestilles en egen.
      let followUpReviewTaskId: string | null = null;
      if (completed.ok) {
        const pending = (await ports.notApplicable.list()).find(
          (candidate) =>
            candidate.ingredientId === task.subjectId &&
            candidate.dimension === dimension &&
            candidate.status === "awaiting_review",
        );
        if (pending) {
          const names = {
            name: typeof task.payload.name === "string" ? task.payload.name : task.subjectId,
            slug: typeof task.payload.slug === "string" ? task.payload.slug : task.subjectId,
          };
          followUpReviewTaskId = (await orderReview(ports, caller.label, pending, names)).task.id;
        }
      }
      return ok({
        verdict: input.verdict,
        followUpReviewTaskId,
        completed: completed.ok,
        ...(completed.ok ? {} : { completionProblem: "Oppgaven kunne ikke leveres." }),
      });
    },
  };

  return [mark, review] as unknown as ActionDefinition[];
}

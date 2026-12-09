import type { AgentTask } from "@etisk-mat/domain";
import { NUTRITION_LENDERS } from "@etisk-mat/matvaretabellen";
import { welfareAnimalLabel } from "./agent-gap-fill-suggestions";

/**
 * Redaktørens innsyn i «fyll hull» som agentene gjør selv (ADR 0177, adminavvikling trinn A). Når klima
 * og dyrevelferd fylles automatisk og kontrolleres av en uavhengig kontrollør, trenger redaktøren ikke
 * godkjenne noe, men skal kunne se hva som er gjort og hva som står fast. Ren logikk over agentkøen, så
 * den kan enhetstestes; siden henter oppgavene og viser resultatet i dagligdags språk.
 */

/**
 * Dimensjonene der admin-«Godkjenn» er avviklet etter verifisert pilot (ADR 0177, trinn A). Bevisst
 * egen liste, ikke `AGENT_FILLABLE_GAP_DIMENSIONS`: en ny agentfyllbar dimensjon beholder
 * admin-godkjenningen til dens egen pilot er verifisert. Pris ble avviklet etter prispiloten 2026-12-09.
 */
export const ADMIN_APPROVAL_RETIRED_DIMENSIONS: readonly string[] = [
  "environment",
  "welfare",
  "nutrition",
  "price",
];

/**
 * Dimensjonene redaktøren ser i innsynet «Fylles automatisk»: de som er prøvd ut i pilot. Redaktøren
 * retter kildedyr og datalån på ingredienssiden og kan fjerne automatiske klimatall og priser der.
 */
export const AGENT_FILL_OVERVIEW_DIMENSIONS: readonly string[] = [
  "environment",
  "welfare",
  "nutrition",
  "price",
];

const LENDER_NAME = new Map(NUTRITION_LENDERS.map((lender) => [lender.id, lender.name]));

export type AgentFillReviewState = "approved" | "rejected" | "awaiting_review";

export interface AgentFillRow {
  taskId: string;
  ingredientId: string;
  /** Navnet slik oppgaven kjente det (kan være eldre enn katalogen; siden overstyrer med levende navn). */
  name: string;
  slug: string | null;
  dimension: string;
  /** Det agenten valgte, i dagligdags norsk (aldri en rå oppslagsnøkkel). */
  choice: string;
  review: AgentFillReviewState;
  /** Kontrollørens begrunnelse ved underkjenning. */
  reviewReason: string | null;
  completedAt: string | null;
}

export interface AgentStuckRow {
  taskId: string;
  ingredientId: string;
  name: string;
  slug: string | null;
  dimension: string;
}

export interface AgentFillOverview {
  filled: AgentFillRow[];
  /** Oppgaver agentene ga fra seg fordi de ikke fant et forsvarlig valg. */
  stuck: AgentStuckRow[];
  /** Hull som ligger i køen eller er under arbeid nå. */
  inProgress: number;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Agentens valg i dagligdags norsk for redaktøren. Kildedyr vises med de samme etikettene som de gamle
 * godkjenningskortene; for klima viste kortene aldri den engelske kildekategorien, så vi gjør det heller
 * ikke her. Detaljene står på ingredienssiden.
 */
export function describeAgentChoice(dimension: string, lookupKey: string): string {
  if (dimension === "welfare") {
    const animal = welfareAnimalLabel(lookupKey);
    return animal
      ? `Dyret ingrediensen kommer fra: ${animal}.`
      : "Dyret ingrediensen kommer fra er lagt inn.";
  }
  if (dimension === "environment") return "Klima- og miljøtall er lagt inn fra en godkjent kilde.";
  if (dimension === "nutrition") {
    const lender = LENDER_NAME.get(lookupKey);
    return lender
      ? `Næringsinnhold lånt fra «${lender}».`
      : "Næringsinnhold lånt fra en lignende ingrediens.";
  }
  // Oppslagsnøkkelen for pris er strekkoder; de vises aldri for redaktøren.
  if (dimension === "price") return "Pris lagt inn fra butikkpriser.";
  return "Verdien er lagt inn fra en godkjent kilde.";
}

function gapKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}

function identity(task: AgentTask) {
  return {
    taskId: task.id,
    ingredientId: task.subjectId,
    name: text(task.payload.name) ?? task.subjectId,
    slug: text(task.payload.slug),
    dimension: task.subjectDetail,
  };
}

export function buildAgentFillOverview(
  tasks: readonly AgentTask[],
  dimensions: readonly string[],
  options: {
    limit?: number;
    /**
     * Hull som fortsatt er åpne (`ingrediensId::dimensjon`). Når satt, vises en fastlåst oppgave bare
     * hvis hullet fortsatt er åpent – har en redaktør fylt det senere, er det ikke lenger noe å vise.
     */
    openGapKeys?: ReadonlySet<string>;
  } = {},
): AgentFillOverview {
  const { limit = 20, openGapKeys } = options;
  const wanted = new Set(dimensions);
  const relevant = tasks.filter(
    (task) => task.subjectType === "ingredient" && wanted.has(task.subjectDetail),
  );

  // Kontrollens utfall per fylleoppgave (quality_check.payload.fillTaskId → review i resultatet).
  const reviewByFillTask = new Map<
    string,
    { state: AgentFillReviewState; reason: string | null }
  >();
  for (const task of relevant) {
    if (task.kind !== "quality_check") continue;
    const fillTaskId = text(task.payload.fillTaskId);
    if (!fillTaskId) continue;
    const review = record(task.result?.review);
    const verdict = review?.verdict;
    reviewByFillTask.set(fillTaskId, {
      state:
        task.status === "done" && verdict === "approve"
          ? "approved"
          : task.status === "done" && verdict === "reject"
            ? "rejected"
            : "awaiting_review",
      reason: verdict === "reject" ? text(review?.reason) : null,
    });
  }

  const filled: AgentFillRow[] = [];
  const stuck: AgentStuckRow[] = [];
  let inProgress = 0;
  for (const task of relevant) {
    if (task.kind !== "fill_gap") continue;
    if (task.status === "pending" || task.status === "claimed") {
      inProgress += 1;
      continue;
    }
    if (task.status === "blocked") {
      if (!openGapKeys || openGapKeys.has(gapKey(task.subjectId, task.subjectDetail))) {
        stuck.push(identity(task));
      }
      continue;
    }
    const fill = record(task.result?.fill);
    const lookupKey = text(fill?.lookupKey);
    if (task.status !== "done" || !lookupKey) continue;
    const review = reviewByFillTask.get(task.id);
    filled.push({
      ...identity(task),
      choice: describeAgentChoice(task.subjectDetail, lookupKey),
      review: review?.state ?? "awaiting_review",
      reviewReason: review?.reason ?? null,
      completedAt: task.completedAt,
    });
  }

  filled.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  return { filled: filled.slice(0, limit), stuck, inProgress };
}

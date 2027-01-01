import "server-only";
import { randomUUID } from "node:crypto";
import {
  currentRecipeReviewDecisions,
  decidedForEarlierVersion,
  isAgentDecidableCandidateStatus,
  quantityCoverage,
  type RecipeReviewDecision,
} from "@etisk-mat/domain";
import {
  AGENT_RECIPE_ISSUE_KINDS,
  type RecipeDecisionDetail,
  type RecipeDecisionPort,
  type RecipeDecisionView,
} from "@etisk-mat/agent-api";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { loadPipelineAdminData, type PipelineCandidateView } from "@/data/pipeline-admin";
import {
  buildRecipeReviewDecision,
  candidateById,
  loadCandidateIngredientNames,
  loadCandidateRecipe,
  loadCandidateSourceIngredientLines,
  loadRecipeReviewDetail,
} from "@/data/recipe-review";
import { loadAllReviewIssues } from "@/data/review-issue";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { describeRecipe, loadResolutions, pendingIssues } from "./recipe-issue-port";
import { rerunsInProgress } from "./pipeline-run";
import { candidateBaseline } from "./run-locks";

/**
 * Oppskrifter til vurdering for agentkontrollen (ADR 0187, trinn D), på samme data som admin-flaten:
 * kandidatene og gatens grunner leses fra fil-køen, og beslutningene ligger i `recipe_review_decisions`.
 */

/** Alle lagrede beslutninger som gjelder. Kaster ved lagringsfeil, så en feil aldri ser ut som «ingen beslutning». */
async function loadDecisions(): Promise<Map<string, RecipeReviewDecision>> {
  const repo = getRecipeReviewRepository();
  const decisions = currentRecipeReviewDecisions(
    repo ? await repo.list() : [],
    loadPipelineAdminData().candidates,
  );
  return new Map(decisions.map((decision) => [decision.candidateId, decision]));
}

interface Context {
  decisions: Map<string, RecipeReviewDecision>;
  running: Map<string, string>;
  issueCounts: Map<string, { agentFixable: number; other: number }>;
  unapplied: Map<string, number>;
}

/**
 * Løsninger som er lagret, men ikke innført ennå (problemet står fortsatt åpent i fil-køen), per
 * oppskrift. Da gjelder ikke oppskriftsfila lenger, så oppskriften kan ikke avgjøres før neste kjøring.
 */
async function unappliedResolutions(): Promise<Map<string, number>> {
  const stored = new Set((await loadResolutions()).map((item) => item.issueId));
  const counts = new Map<string, number>();
  for (const issue of loadAllReviewIssues()) {
    if (!issue.candidateId || issue.status !== "open" || !stored.has(issue.id)) continue;
    counts.set(issue.candidateId, (counts.get(issue.candidateId) ?? 0) + 1);
  }
  return counts;
}

async function loadContext(): Promise<Context> {
  const [decisions, running, issues, unapplied] = await Promise.all([
    loadDecisions(),
    rerunsInProgress(),
    pendingIssues(),
    unappliedResolutions(),
  ]);
  const issueCounts = new Map<string, { agentFixable: number; other: number }>();
  for (const issue of issues) {
    const counts = issueCounts.get(issue.candidateId ?? "") ?? { agentFixable: 0, other: 0 };
    if (AGENT_RECIPE_ISSUE_KINDS.includes(issue.kind)) counts.agentFixable += 1;
    else counts.other += 1;
    issueCounts.set(issue.candidateId ?? "", counts);
  }
  return { decisions, running, issueCounts, unapplied };
}

function describe(candidate: PipelineCandidateView, context: Context): RecipeDecisionDetail | null {
  if (!isAgentDecidableCandidateStatus(candidate.status)) return null;
  const review = loadRecipeReviewDetail(candidate.id);
  const recipe = loadCandidateRecipe(candidate.id);
  const described = recipe
    ? describeRecipe(recipe, loadCandidateIngredientNames(candidate.id))
    : null;
  const decision = context.decisions.get(candidate.id);
  const heldBecause =
    candidate.status === "blocked_on_ingredients"
      ? [candidate.lastError ?? "Holdt tilbake: for lite kildebelagt data til å beregne noen skår."]
      : (review?.blockers ?? []);
  const view: RecipeDecisionView = {
    candidateId: candidate.id,
    recipeId: candidate.recipeId ?? null,
    recipeTitle: recipe?.title ?? candidate.sourceTitle ?? null,
    status: candidate.status,
    heldBecause,
    notes: review?.notes ?? [],
    skeptic: {
      status: review?.skepticStatus ?? null,
      requiredActions: review?.requiredActions ?? [],
      findings: review?.findings ?? [],
    },
    openIssues: context.issueCounts.get(candidate.id) ?? { agentFixable: 0, other: 0 },
    quantities: quantityCoverage(described?.ingredients ?? []),
    source: { title: recipe?.source.title ?? null, url: candidate.sourceUrl ?? null },
    decision: decision
      ? { decision: decision.decision, reviewedBy: decision.reviewedBy ?? null }
      : null,
    rerunInProgress: context.running.has(candidate.id),
    unappliedResolutions: context.unapplied.get(candidate.id) ?? 0,
    fingerprint: candidateBaseline(candidate.id),
  };
  return {
    ...view,
    recipe: described,
    sourceIngredientLines: loadCandidateSourceIngredientLines(candidate.id) ?? [],
  };
}

export function createWebRecipeDecisionPort(): RecipeDecisionPort {
  return {
    async list() {
      const context = await loadContext();
      return loadPipelineAdminData()
        .candidates.map((candidate) => describe(candidate, context))
        .filter((detail): detail is RecipeDecisionDetail => detail !== null)
        .map(({ recipe: _recipe, sourceIngredientLines: _lines, ...view }) => view);
    },

    async get(candidateId) {
      const candidate = candidateById(candidateId);
      if (!candidate) return null;
      const detail = describe(candidate, await loadContext());
      return detail ? { detail, fingerprint: candidateBaseline(candidateId) } : null;
    },

    async publishedRecipe(recipeId) {
      // search gir databasens UUID (uuidv5 av fil-id-en, samme bro som seedingen); fil-køen bruker
      // recipe-…. Begge former godtas, og svaret gir alltid fil-id-en.
      const toDbId = createFixtureIdToUuidMapper();
      const candidate = loadPipelineAdminData().candidates.find(
        (item) =>
          item.status === "published" &&
          item.recipeId !== undefined &&
          (item.recipeId === recipeId || toDbId(item.recipeId) === recipeId),
      );
      const title = candidate ? loadCandidateRecipe(candidate.id)?.title : undefined;
      return candidate?.recipeId && title ? { recipeId: candidate.recipeId, title } : null;
    },

    async recordRejection(input) {
      const repo = getRecipeReviewRepository();
      if (!repo) {
        return { ok: false, code: "not_awaiting", message: "Beslutningene kan ikke lagres her." };
      }
      const candidate = candidateById(input.candidateId);
      if (!candidate || !isAgentDecidableCandidateStatus(candidate.status)) {
        return {
          ok: false,
          code: "not_awaiting",
          message: "Oppskriften står ikke lenger til vurdering.",
        };
      }
      if ((await rerunsInProgress()).has(input.candidateId)) {
        return {
          ok: false,
          code: "rerun_in_progress",
          message: "Oppskriften er sendt til en ny kjøring som ikke er ferdig.",
        };
      }
      if (((await unappliedResolutions()).get(input.candidateId) ?? 0) > 0) {
        return {
          ok: false,
          code: "awaiting_rerun",
          message:
            "Oppskriften har lagrede løsninger som ikke er innført ennå. Den avgjøres etter neste kjøring.",
        };
      }
      if (candidateBaseline(input.candidateId) !== input.fingerprint) {
        return {
          ok: false,
          code: "stale_proposal",
          message: "Oppskriften er endret siden forslaget ble laget.",
        };
      }
      const now = new Date().toISOString();
      const decision = buildRecipeReviewDecision(
        { candidateId: input.candidateId, decision: "rejected", notes: input.notes },
        { id: randomUUID(), now, reviewedBy: input.reviewedBy },
      );
      const previous = await repo.findByCandidate(input.candidateId);
      const inserted =
        previous && decidedForEarlierVersion(previous, candidate)
          ? await repo.replaceOutdated(previous.id, decision)
          : await repo.insertIfAbsent(decision);
      return inserted
        ? { ok: true }
        : {
            ok: false,
            code: "already_decided",
            message: "Oppskriften har allerede en beslutning, og den overskrives ikke.",
          };
    },
  };
}

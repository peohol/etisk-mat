import "server-only";
import { randomUUID } from "node:crypto";
import {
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
import { loadPipelineAdminData, type PipelineCandidateView } from "@/data/pipeline-admin";
import {
  buildRecipeReviewDecision,
  loadCandidateIngredientNames,
  loadCandidateRecipe,
  loadCandidateSourceIngredientLines,
  loadRecipeReviewDetail,
} from "@/data/recipe-review";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import {
  candidateBaseline,
  describeRecipe,
  pendingIssues,
  rerunsInProgress,
} from "./recipe-issue-port";

/**
 * Oppskrifter til vurdering for agentkontrollen (ADR 0187, trinn D), på samme data som admin-flaten:
 * kandidatene og gatens grunner leses fra fil-køen, og beslutningene ligger i `recipe_review_decisions`.
 */

/** Alle lagrede beslutninger. Kaster ved lagringsfeil, så en feil aldri ser ut som «ingen beslutning». */
async function loadDecisions(): Promise<Map<string, RecipeReviewDecision>> {
  const repo = getRecipeReviewRepository();
  const decisions = repo ? await repo.list() : [];
  return new Map(decisions.map((decision) => [decision.candidateId, decision]));
}

interface Context {
  decisions: Map<string, RecipeReviewDecision>;
  running: Map<string, string>;
  issueCounts: Map<string, { agentFixable: number; other: number }>;
}

async function loadContext(): Promise<Context> {
  const [decisions, running, issues] = await Promise.all([
    loadDecisions(),
    rerunsInProgress(),
    pendingIssues(),
  ]);
  const issueCounts = new Map<string, { agentFixable: number; other: number }>();
  for (const issue of issues) {
    const counts = issueCounts.get(issue.candidateId ?? "") ?? { agentFixable: 0, other: 0 };
    if (AGENT_RECIPE_ISSUE_KINDS.includes(issue.kind)) counts.agentFixable += 1;
    else counts.other += 1;
    issueCounts.set(issue.candidateId ?? "", counts);
  }
  return { decisions, running, issueCounts };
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
    fingerprint: candidateBaseline(candidate.id),
  };
  return {
    ...view,
    recipe: described,
    sourceIngredientLines: loadCandidateSourceIngredientLines(candidate.id) ?? [],
  };
}

function candidateById(candidateId: string): PipelineCandidateView | undefined {
  return loadPipelineAdminData().candidates.find((candidate) => candidate.id === candidateId);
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
      const candidate = loadPipelineAdminData().candidates.find(
        (item) => item.status === "published" && item.recipeId === recipeId,
      );
      const title = candidate ? loadCandidateRecipe(candidate.id)?.title : undefined;
      return candidate && title ? { recipeId, title } : null;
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
      if (candidateBaseline(input.candidateId) !== input.fingerprint) {
        return {
          ok: false,
          code: "stale_proposal",
          message: "Oppskriften er endret siden forslaget ble laget.",
        };
      }
      const now = new Date().toISOString();
      const inserted = await repo.insertIfAbsent(
        buildRecipeReviewDecision(
          { candidateId: input.candidateId, decision: "rejected", notes: input.notes },
          { id: randomUUID(), now, reviewedBy: input.reviewedBy },
        ),
      );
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

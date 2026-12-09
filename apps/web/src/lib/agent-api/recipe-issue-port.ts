import "server-only";
import { randomUUID } from "node:crypto";
import { pendingReviewIssues, type Recipe, type ReviewIssue } from "@etisk-mat/domain";
import type {
  ProposedRecipeResolution,
  RecipeIssuePort,
  RecipeIssueRecipe,
  RecipeIssueView,
} from "@etisk-mat/agent-api";
import {
  isCandidateAwaitingReview,
  loadCandidateIngredientNames,
  loadCandidateRecipe,
  type CandidateIngredientNames,
} from "@/data/recipe-review";
import {
  buildReviewResolution,
  loadAllReviewIssues,
  reviewResolutionSnapshot,
} from "@/data/review-issue";
import { buildResolutionPreview } from "@/data/review-preview";
import { resolveCanonicalIngredientId } from "@/data/published-ingredients";
import { triggerPipelineRun } from "@/lib/pipeline-trigger";
import { getReviewResolutionRepository } from "@/lib/supabase/review-resolution";
import { recordReviewAuditEvent } from "@/lib/supabase/review-resolution-audit";

/**
 * Oppskriftsproblemer for agentkøen (ADR 0181, trinn C), på samme data og regler som admin-flaten:
 * problemene leses fra fil-køen, beslutningene ligger i `review_resolutions`, forhåndsvisningen er den
 * samme deterministiske som admin ser, og en ny kjøring bes om på samme måte som admins knapp.
 */

/** Åpne problemer (uten beslutning) for oppskrifter som venter på vurdering. Kaster ved lagringsfeil. */
async function openIssues(): Promise<ReviewIssue[]> {
  const repo = getReviewResolutionRepository();
  if (!repo) return [];
  const resolutions = await repo.list();
  return pendingReviewIssues(loadAllReviewIssues(), resolutions).filter(
    (issue) => issue.candidateId !== undefined && isCandidateAwaitingReview(issue.candidateId),
  );
}

function view(
  issue: ReviewIssue,
  recipe: Recipe | undefined,
  names: CandidateIngredientNames,
): RecipeIssueView {
  const lineName =
    issue.linePosition !== undefined ? names.byLinePosition.get(issue.linePosition) : undefined;
  const idName = issue.ingredientId ? names.byIngredientId.get(issue.ingredientId) : undefined;
  return {
    issueId: issue.id,
    candidateId: issue.candidateId ?? "",
    recipeTitle: recipe?.title ?? null,
    kind: issue.kind,
    severity: issue.severity,
    explanation: issue.explanation,
    agentSuggestion: issue.agentSuggestion ?? null,
    subject: {
      linePosition: issue.linePosition ?? null,
      ingredientName: lineName ?? idName ?? null,
      stepOrder: issue.stepOrder ?? null,
      equipmentName: issue.equipmentName ?? null,
    },
    context: issue.context ?? null,
  };
}

function describeRecipe(recipe: Recipe, names: CandidateIngredientNames): RecipeIssueRecipe {
  return {
    title: recipe.title,
    servings: recipe.servings,
    source: { title: recipe.source.title, url: recipe.source.url ?? null },
    ingredients: recipe.ingredients.map((line, position) => ({
      position,
      ingredientId: line.ingredientId,
      name: names.byLinePosition.get(position) ?? line.ingredientId,
      displayQuantity: line.displayQuantity ?? null,
      displayUnit: line.displayUnit ?? null,
      note: line.note ?? null,
      optional: line.optional,
      unspecifiedQuantity: line.unspecifiedQuantity === true,
      section: line.section ?? null,
    })),
    equipment: recipe.equipment,
    preparationSteps: recipe.preparationSteps,
    cookingSteps: recipe.cookingSteps,
    steps: recipe.steps,
  };
}

async function findOpen(issueId: string) {
  const issue = (await openIssues()).find((candidate) => candidate.id === issueId);
  if (!issue?.candidateId) return null;
  const recipe = loadCandidateRecipe(issue.candidateId);
  if (!recipe) return null;
  return { issue, recipe, names: loadCandidateIngredientNames(issue.candidateId) };
}

/**
 * Samme tolkning som admin-skjemaet: et valgt ingrediensnavn i `choose_match` løses mot korpuset, så
 * linjen aldri nøkles om til en ukjent id.
 */
function normalize(proposal: ProposedRecipeResolution): ProposedRecipeResolution | null {
  if (proposal.action !== "choose_match") return proposal;
  const raw = proposal.structuredPayload?.matchedIngredientId;
  const matchedIngredientId =
    typeof raw === "string" ? resolveCanonicalIngredientId(raw.trim()) : undefined;
  return matchedIngredientId ? { ...proposal, structuredPayload: { matchedIngredientId } } : null;
}

function build(proposal: ProposedRecipeResolution, extra: { reviewedBy?: string; notes?: string }) {
  const now = new Date().toISOString();
  return buildReviewResolution(
    {
      issueId: proposal.issueId,
      action: proposal.action,
      ...(proposal.freeText ? { freeText: proposal.freeText } : {}),
      ...(proposal.structuredPayload ? { structuredPayload: proposal.structuredPayload } : {}),
      ...extra,
    },
    { id: randomUUID(), now },
  );
}

const NOT_OPEN = {
  ok: false as const,
  code: "not_open" as const,
  message: "Problemet er ikke åpent lenger (avgjort, eller oppskriften er kjørt på nytt).",
};

export function createWebRecipeIssuePort(): RecipeIssuePort {
  return {
    async listOpenIssues() {
      const issues = await openIssues();
      const byCandidate = new Map<
        string,
        { recipe: Recipe | undefined; names: CandidateIngredientNames }
      >();
      return issues.map((issue) => {
        const candidateId = issue.candidateId ?? "";
        let context = byCandidate.get(candidateId);
        if (!context) {
          context = {
            recipe: loadCandidateRecipe(candidateId),
            names: loadCandidateIngredientNames(candidateId),
          };
          byCandidate.set(candidateId, context);
        }
        return view(issue, context.recipe, context.names);
      });
    },

    async getIssue(issueId) {
      const found = await findOpen(issueId);
      if (!found) return null;
      return {
        issue: view(found.issue, found.recipe, found.names),
        recipe: describeRecipe(found.recipe, found.names),
      };
    },

    async preview(proposal) {
      const found = await findOpen(proposal.issueId);
      if (!found) return NOT_OPEN;
      const normalized = normalize(proposal);
      if (!normalized) {
        return {
          ok: false,
          code: "invalid",
          message: "Fant ikke ingrediensen du valgte. Bruk id-en fra search.",
        };
      }
      try {
        const preview = buildResolutionPreview({
          recipe: found.recipe,
          issue: found.issue,
          resolution: build(normalized, {}),
          now: new Date().toISOString(),
        });
        if (!preview.applied) {
          return {
            ok: false,
            code: "not_applied",
            message: `Løsningen ville ikke endret oppskriften: ${preview.reason ?? "ukjent grunn"}.`,
          };
        }
        return { ok: true, preview: { ...preview } };
      } catch {
        return {
          ok: false,
          code: "invalid",
          message: "Handlingen er ikke gyldig for dette problemet.",
        };
      }
    },

    async record(proposal) {
      const repo = getReviewResolutionRepository();
      if (!repo) return { ok: false, code: "invalid", message: "Databasen er ikke tilgjengelig." };
      const found = await findOpen(proposal.issueId);
      if (!found?.issue.candidateId) return NOT_OPEN;
      const normalized = normalize(proposal);
      if (!normalized)
        return { ok: false, code: "invalid", message: "Fant ikke den valgte ingrediensen." };
      let resolution;
      try {
        resolution = build(normalized, { reviewedBy: proposal.reviewedBy, notes: proposal.notes });
      } catch {
        return {
          ok: false,
          code: "invalid",
          message: "Handlingen er ikke gyldig for dette problemet.",
        };
      }
      // Bare når problemet er uten beslutning: en redaktør kan ha avgjort det imens.
      if (!(await repo.insertIfAbsent(resolution))) {
        return {
          ok: false,
          code: "already_resolved",
          message: "Problemet ble avgjort av noen andre mens kontrollen pågikk.",
        };
      }
      await recordReviewAuditEvent(
        {
          ...reviewResolutionSnapshot(resolution, found.issue.candidateId),
          reviewedBy: proposal.reviewedBy,
        },
        "applied",
      );
      return { ok: true };
    },

    async requestRerun(candidateId, reason) {
      const title = loadCandidateRecipe(candidateId)?.title;
      const label = title ? `«${title}» (${candidateId})` : candidateId;
      return triggerPipelineRun(
        `${reason} Kjør «pnpm pipeline apply-review-issues» og deretter pipelinen for kandidaten ${label}.`,
      );
    },
  };
}

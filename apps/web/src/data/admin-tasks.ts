import "server-only";
import { pendingReviewCandidateIds } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper, loadLiveCatalogAllowlist } from "@etisk-mat/repository";
import { computeOpenIngredientGaps } from "@/data/ingredient-gaps";
import { splitReviewQueue } from "@/data/ingredient-review";
import { selectPublishedNotLive } from "@/data/live-catalog-status";
import { findPipelineDir, loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadRecipeDataGapsByCandidate } from "@/data/recipe-readiness";
import { loadAllReviewIssues, openIssueCountByCandidate } from "@/data/review-issue";
import {
  appliedSuggestionKey,
  loadAgentSubstitutionEntries,
  resolveAgentSuggestions,
  type DisplayRecipeLines,
} from "@/data/agent-substitution-suggestions";
import { nameByIngredientId } from "@/data/recipe-edit-facts";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { countOpenClarifications } from "@/lib/supabase/clarifications";
import { publishedRecipeViews } from "@/lib/recipe-data";

/*
 * Antall ventende admin-oppgaver per seksjon (ADR 0152) – grunnlaget for tallindikatorene i
 * admin-menyen og «Admin»-punktet i hovedmenyen. Teller KUN ting admin må ta stilling til, og
 * nøyaktig det «Mangler og forslag»-siden viser:
 *
 *  - Ingrediens-review: nye ingredienser som venter på godkjenn/slå sammen/avvis.
 *  - Mangler og forslag: oppskrifter som venter på vurdering (eller har spørsmål til redaktøren),
 *    publiseringsklare oppskrifter som kan gjøres synlige, og byttealternativ-forslag.
 *    Datahull i ingrediensene teller IKKE: dem fyller systemet selv (ADR 0190).
 */

export interface AdminTaskCounts {
  /** Nye ingredienser som venter på review. */
  ingredientReview: number;
  /** Handlingskrevende punkter på «Mangler og forslag». */
  gaps: number;
  /** Faglige spørsmål fra agentene som venter på svar (avklaringskøen, ADR 0182). */
  questions: number;
  total: number;
}

const mapRecipeId = createFixtureIdToUuidMapper();

export async function loadAdminTaskCounts(): Promise<AdminTaskCounts> {
  const [ingredientDecisions, recipeDecisions, reviewResolutions, openGaps, views, questions] =
    await Promise.all([
      loadIngredientReviewDecisions(),
      loadRecipeReviewDecisions(),
      loadReviewResolutions(),
      computeOpenIngredientGaps(),
      publishedRecipeViews(),
      countOpenClarifications(),
    ]);

  const pipeline = loadPipelineAdminData();

  // 1) Ingrediens-review: utkast uten beslutning.
  const { pending } = splitReviewQueue(pipeline.ingredientDrafts, ingredientDecisions);
  const ingredientReview = pending.length;

  // 2a) Oppskrifter som venter: needs_review uten beslutning, eller med spørsmål til redaktøren.
  // Samme utvalg som siden: en `published` kandidat teller bare når den faktisk er live (ADR 0156).
  const pendingCandidates = new Set(
    pendingReviewCandidateIds(
      pipeline.candidates
        .filter((candidate) => candidate.status === "needs_review")
        .map((candidate) => candidate.id),
      recipeDecisions,
    ),
  );
  const openIssues = openIssueCountByCandidate(loadAllReviewIssues(), reviewResolutions);
  const liveRecipeIds = new Set(views.map((view) => view.id));
  const candidateCount = pipeline.candidates.filter(
    (candidate) =>
      candidate.status !== "rejected" &&
      (candidate.status !== "published" ||
        (candidate.recipeId !== undefined && liveRecipeIds.has(candidate.recipeId))) &&
      (pendingCandidates.has(candidate.id) || (openIssues.get(candidate.id) ?? 0) > 0),
  ).length;

  // 2b) Publiseringsklare oppskrifter som kan gjøres synlige (alle datahull lukket, ADR 0190).
  const publishedNotLive = selectPublishedNotLive(
    pipeline.candidates,
    loadLiveCatalogAllowlist(findPipelineDir()),
    liveRecipeIds,
  );
  const dataGapsByCandidate = await loadRecipeDataGapsByCandidate(
    publishedNotLive.map((recipe) => recipe.candidateId),
    openGaps,
  );
  const readyCount = publishedNotLive.filter(
    (recipe) => (dataGapsByCandidate.get(recipe.candidateId) ?? []).length === 0,
  ).length;

  // 2c) Byttealternativ-forslag som kan godkjennes.
  const suggestionEntries = loadAgentSubstitutionEntries();
  let suggestionCount = 0;
  if (suggestionEntries.length > 0) {
    const suggestionRecipeIds = new Set(suggestionEntries.map((entry) => entry.recipeId));
    const appliedKeys = new Set<string>();
    for (const view of views) {
      if (!suggestionRecipeIds.has(view.id)) continue;
      try {
        const stored = await loadSubstitutionsForRecipe(mapRecipeId(view.id));
        for (const sub of stored) {
          if (sub.provenanceRunId !== undefined) {
            appliedKeys.add(
              appliedSuggestionKey(view.id, sub.recipeIngredientPosition, sub.provenanceRunId),
            );
          }
        }
      } catch {
        // Uten DB teller vi forslaget som ventende – ærlig nok for en indikator.
      }
    }
    const displayRecipesById = new Map<string, DisplayRecipeLines>(
      views.map((view) => [view.id, { lineNames: view.ingredients.map((line) => line.name) }]),
    );
    suggestionCount = resolveAgentSuggestions(
      suggestionEntries,
      displayRecipesById,
      new Map(nameByIngredientId),
      appliedKeys,
    ).filter((suggestion) => suggestion.valid && !suggestion.alreadyApplied).length;
  }

  const gaps = candidateCount + readyCount + suggestionCount;
  return { ingredientReview, gaps, questions, total: ingredientReview + gaps + questions };
}

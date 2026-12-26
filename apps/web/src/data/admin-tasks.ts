import "server-only";
import { loadLiveCatalogAllowlist } from "@etisk-mat/repository";
import { computeOpenIngredientGaps } from "@/data/ingredient-gaps";
import { splitReviewQueue } from "@/data/ingredient-review";
import { selectPublishedNotLive } from "@/data/live-catalog-status";
import { findPipelineDir, loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadRecipeDataGapsByCandidate } from "@/data/recipe-readiness";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";
import { countOpenClarifications } from "@/lib/supabase/clarifications";
import { publishedRecipeViews } from "@/lib/recipe-data";

/*
 * Antall ventende admin-oppgaver per seksjon (ADR 0152) – grunnlaget for tallindikatorene i
 * admin-menyen og «Admin»-punktet i hovedmenyen. Teller KUN ting admin må ta stilling til, og
 * det samme som sidene viser som oppgaver:
 *
 *  - Ingrediens-review: nye ingredienser som venter på godkjenn/slå sammen/avvis.
 *  - Oppskrifter og data: publiseringsklare oppskrifter som kan gjøres synlige. Oppskrifter til
 *    vurdering, problemene i dem og datahull teller IKKE: dem løser systemet selv (ADR 0189/0190).
 */

export interface AdminTaskCounts {
  /** Nye ingredienser som venter på review. */
  ingredientReview: number;
  /** Handlingskrevende punkter på «Oppskrifter og data». */
  gaps: number;
  /** Faglige spørsmål fra agentene som venter på svar (avklaringskøen, ADR 0182). */
  questions: number;
  total: number;
}

export async function loadAdminTaskCounts(): Promise<AdminTaskCounts> {
  const [ingredientDecisions, openGaps, views, questions] = await Promise.all([
    loadIngredientReviewDecisions(),
    computeOpenIngredientGaps(),
    publishedRecipeViews(),
    countOpenClarifications(),
  ]);

  const pipeline = loadPipelineAdminData();

  // 1) Ingrediens-review: utkast uten beslutning.
  const { pending } = splitReviewQueue(pipeline.ingredientDrafts, ingredientDecisions);
  const ingredientReview = pending.length;

  // 2) Publiseringsklare oppskrifter som kan gjøres synlige (alle datahull lukket, ADR 0190).
  const publishedNotLive = selectPublishedNotLive(
    pipeline.candidates,
    loadLiveCatalogAllowlist(findPipelineDir()),
    new Set(views.map((view) => view.id)),
  );
  const dataGapsByCandidate = await loadRecipeDataGapsByCandidate(
    publishedNotLive.map((recipe) => recipe.candidateId),
    openGaps,
  );
  const gaps = publishedNotLive.filter(
    (recipe) => (dataGapsByCandidate.get(recipe.candidateId) ?? []).length === 0,
  ).length;

  return { ingredientReview, gaps, questions, total: ingredientReview + gaps + questions };
}

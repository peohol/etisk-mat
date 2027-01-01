import "server-only";
import { loadCatalogReadiness } from "@etisk-mat/repository";
import { loadIngredientGapState } from "@/data/ingredient-gaps";
import { hasServingsGap } from "@/data/ingredient-gaps-core";
import {
  liveVersions,
  selectPublishedNotLive,
  type PublishedNotLiveRecipe,
} from "@/data/live-catalog-status";
import { findPipelineDir, loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadRecipeDataGapsByCandidate } from "@/data/recipe-readiness";

export interface RecipesNotLive {
  /** Alt er på plass (ADR 0190). Redaktøren kan gjøre dem synlige. */
  ready: PublishedNotLiveRecipe[];
  waitingForSubRecipe: PublishedNotLiveRecipe[];
  /** Porsjoner som ikke står i kilden må avklares (#674). Resten av hullene fyller systemet selv. */
  waitingForServings: PublishedNotLiveRecipe[];
  waitingForData: PublishedNotLiveRecipe[];
}

/** De ferdige oppskriftene som ikke er synlige ennå (ADR 0172), delt på det de venter på. */
export async function loadRecipesNotLive(
  gapState?: Awaited<ReturnType<typeof loadIngredientGapState>>,
  live?: ReadonlyMap<string, string>,
): Promise<RecipesNotLive> {
  const recipes = selectPublishedNotLive(
    loadPipelineAdminData().candidates,
    loadCatalogReadiness(findPipelineDir()),
    new Set((live ?? (await liveVersions())).keys()),
  );
  const result: RecipesNotLive = {
    ready: [],
    waitingForSubRecipe: [],
    waitingForServings: [],
    waitingForData: [],
  };
  if (recipes.length === 0) return result;
  const gapsByCandidate = await loadRecipeDataGapsByCandidate(
    recipes.map(({ candidateId }) => candidateId),
    gapState ?? (await loadIngredientGapState()),
  );
  for (const recipe of recipes) {
    const gaps = gapsByCandidate.get(recipe.candidateId) ?? [];
    const group =
      recipe.waitingFor.length > 0
        ? "waitingForSubRecipe"
        : gaps.length === 0
          ? "ready"
          : hasServingsGap(gaps)
            ? "waitingForServings"
            : "waitingForData";
    result[group].push(recipe);
  }
  return result;
}

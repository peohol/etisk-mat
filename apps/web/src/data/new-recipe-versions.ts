import "server-only";
import { loadCatalogReadiness } from "@etisk-mat/repository";
import { loadIngredientGapState } from "@/data/ingredient-gaps";
import {
  loadLiveCatalog,
  selectNewVersions,
  type LiveCatalog,
  type NewVersionOfLiveRecipe,
} from "@/data/live-catalog-status";
import { findPipelineDir, loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadRecipeDataGapsByCandidate } from "@/data/recipe-readiness";

/** De nye versjonene som kan vises nå: oppskriften er synlig fra før, og ingrediensene har data på plass (ADR 0190). */
export async function loadNewVersions(
  gapState?: Awaited<ReturnType<typeof loadIngredientGapState>>,
  live?: LiveCatalog,
): Promise<NewVersionOfLiveRecipe[]> {
  const newVersions = selectNewVersions(
    loadPipelineAdminData().candidates,
    loadCatalogReadiness(findPipelineDir()),
    live ?? (await loadLiveCatalog()),
  );
  if (newVersions.length === 0) return [];
  const gaps = await loadRecipeDataGapsByCandidate(
    newVersions.map(({ candidateId }) => candidateId),
    gapState ?? (await loadIngredientGapState()),
  );
  return newVersions.filter(({ candidateId }) => (gaps.get(candidateId) ?? []).length === 0);
}

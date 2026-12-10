import "server-only";
import { computeOpenIngredientGaps, type IngredientGap } from "@/data/ingredient-gaps";
import { recipeOpenDataGaps, type RecipeDataGap } from "@/data/ingredient-gaps-core";
import { loadCandidateRecipe } from "@/data/recipe-review";

/*
 * Publiseringsklar (ADR 0190): en oppskrift er klar for katalogen først når hver ingrediens har alt på
 * plass – næring, klimaavtrykk, pris og (der det gjelder) dyrevelferd – eller hullet er avklart som
 * «ikke aktuelt» og godkjent av kontrollen. Det eneste redaktøren da legger til selv, er bildet.
 * Hullene leses levende (samme mål som ingredienssiden), ikke fra de foreldede problemkortene.
 */

/** Åpne datahull per kandidat. Ukjent kandidat/oppskrift gir ingen oppføring. */
export async function loadRecipeDataGapsByCandidate(
  candidateIds: readonly string[],
  openGaps?: readonly IngredientGap[],
): Promise<Map<string, RecipeDataGap[]>> {
  const result = new Map<string, RecipeDataGap[]>();
  if (candidateIds.length === 0) return result;
  const gaps = openGaps ?? (await computeOpenIngredientGaps());
  for (const candidateId of candidateIds) {
    const recipe = loadCandidateRecipe(candidateId);
    if (!recipe) continue;
    result.set(
      candidateId,
      recipeOpenDataGaps(
        recipe.ingredients.map((line) => line.ingredientId),
        gaps,
      ),
    );
  }
  return result;
}

/** Åpne datahull for én kandidat (tom liste = publiseringsklar på data). */
export async function loadRecipeDataGaps(candidateId: string): Promise<RecipeDataGap[]> {
  return (await loadRecipeDataGapsByCandidate([candidateId])).get(candidateId) ?? [];
}

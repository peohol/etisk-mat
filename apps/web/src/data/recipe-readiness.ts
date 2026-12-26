import "server-only";
import { Recipe } from "@etisk-mat/domain";
import { loadPipelineCorpus } from "@etisk-mat/repository";
import { computeOpenIngredientGaps, type IngredientGap } from "@/data/ingredient-gaps";
import {
  recipeOpenDataGaps,
  servingsDataGap,
  type RecipeDataGap,
} from "@/data/ingredient-gaps-core";
import { findPipelineDir } from "@/data/pipeline-admin";
import { loadCandidateRecipe } from "@/data/recipe-review";
import { ruleAllowsCountedSpiceWithoutWeight } from "@/lib/agent-api/gap-rules";
import { recipeUnresolvedWeightLines, type UnresolvedWeightLine } from "@/lib/recipe-data";
import { loadDecidedClarificationRules } from "@/lib/supabase/clarifications";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveDisplayOverrides } from "@/lib/supabase/ingredient-display-override";

/*
 * Publiseringsklar (ADR 0190): en oppskrift er klar for katalogen først når hver ingrediens har alt på
 * plass – næring, klimaavtrykk, pris og (der det gjelder) dyrevelferd – eller hullet er avklart som
 * «ikke aktuelt» og godkjent av kontrollen, og hver linje med mengde kan regnes om til gram (#582).
 * Det eneste redaktøren da legger til selv, er bildet. Hullene leses levende (samme mål som ingredienssiden), ikke fra de foreldede problemkortene.
 */

/** Alle oppskriftene i fil-køen, til utflating av underoppskrifter (ADR 0120). Tom uten køen. */
function pipelineRecipesById(): Map<string, Recipe> {
  const dir = findPipelineDir();
  const byId = new Map<string, Recipe>();
  if (dir === undefined) return byId;
  for (const raw of loadPipelineCorpus(dir).recipes) {
    const parsed = Recipe.safeParse(raw);
    if (parsed.success) byId.set(parsed.data.id, parsed.data);
  }
  return byId;
}

/** Åpne datahull per kandidat. Ukjent kandidat/oppskrift gir ingen oppføring. */
export async function loadRecipeDataGapsByCandidate(
  candidateIds: readonly string[],
  openGaps?: readonly IngredientGap[],
): Promise<Map<string, RecipeDataGap[]>> {
  const result = new Map<string, RecipeDataGap[]>();
  if (candidateIds.length === 0) return result;
  const [gaps, borrowExpansion, rules, displayOverrides] = await Promise.all([
    openGaps ?? computeOpenIngredientGaps(),
    loadActiveBorrowExpansion(),
    loadDecidedClarificationRules(),
    loadActiveDisplayOverrides(),
  ]);
  // Et helt krydder i stykk (laurbærblad) trenger ikke vekt når en avgjort regel sier det (ADR 0190 pkt. 8).
  const needsWeight = (line: UnresolvedWeightLine) =>
    !(line.reason === "missing_canonical_mass" && ruleAllowsCountedSpiceWithoutWeight(rules, line));
  const recipesById = pipelineRecipesById();
  for (const candidateId of candidateIds) {
    const recipe = loadCandidateRecipe(candidateId);
    if (!recipe) continue;
    result.set(candidateId, [
      ...recipeOpenDataGaps(
        recipe.ingredients.map((line) => line.ingredientId),
        gaps,
        recipeUnresolvedWeightLines(recipe, borrowExpansion, recipesById, displayOverrides).filter(
          needsWeight,
        ),
      ),
      ...servingsDataGap(recipe),
    ]);
  }
  return result;
}

/** Åpne datahull for én kandidat (tom liste = publiseringsklar på data). */
export async function loadRecipeDataGaps(candidateId: string): Promise<RecipeDataGap[]> {
  return (await loadRecipeDataGapsByCandidate([candidateId])).get(candidateId) ?? [];
}

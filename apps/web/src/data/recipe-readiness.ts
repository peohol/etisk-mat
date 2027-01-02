import "server-only";
import type { Clarification, Recipe } from "@etisk-mat/domain";
import {
  gapDimensionKey,
  isRecipeHeldBack,
  isSubstantialLine,
  lineGivesScore,
  lineLacksNutrition,
  type IngredientReviewDecision,
  type LineReadiness,
} from "@etisk-mat/domain";
import { ingredientIdsWithSubRecipes } from "@etisk-mat/scoring";
import {
  loadIngredientGapState,
  measureIngredientGaps,
  type IngredientGapState,
} from "@/data/ingredient-gaps";
import {
  recipeDataGapsWithClosed,
  servingsDataGap,
  withoutHandledWelfareGaps,
  type RecipeDataGap,
} from "@/data/ingredient-gaps-core";
import { loadPipelineAdminData } from "@/data/pipeline-admin";
import { pipelineRecipesById } from "@/data/pipeline-recipes";
import { resolveMergedIngredients } from "@/data/published-ingredients";
import { loadCandidateRecipe } from "@/data/recipe-review";
import { ruleAllowsCountedLineWithoutWeight } from "@/lib/agent-api/gap-rules";
import {
  pipelineRecipeView,
  previewSubRecipeLink,
  recipeClosedGaps,
  recipeUnresolvedWeightLines,
  type UnresolvedWeightLine,
} from "@/lib/recipe-data";
import { loadActiveAdminEvidenceExpansion } from "@/lib/supabase/ingredient-admin-evidence";
import { loadActiveWelfareExpansion } from "@/lib/supabase/ingredient-welfare-source";
import { isLastingWelfareGap } from "@/lib/welfare-source-store";
import { loadDecidedClarificationRules } from "@/lib/supabase/clarifications";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveDisplayOverrides } from "@/lib/supabase/ingredient-display-override";
import { loadClosedGapKeys } from "@/lib/supabase/gap-not-applicable";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";

/*
 * Publiseringsklar (ADR 0190): en oppskrift er klar for katalogen først når hver ingrediens har alt på
 * plass – næring, klimaavtrykk, pris og (der det gjelder) dyrevelferd – eller hullet er avklart som
 * «ikke aktuelt» og godkjent av kontrollen, og hver linje med mengde kan regnes om til gram (#582). Et
 * velferdshull som aldri kan fylles (honning), stopper ikke når skåren er regnet uten ingrediensen eller lånt (#756).
 * Det eneste redaktøren da legger til selv, er bildet. Hullene leses levende (samme mål som ingredienssiden), ikke fra de foreldede problemkortene.
 */

/** Telte linjer som laurbærblad og timiankvister trenger ikke vekt når en avgjort regel sier det. */
const needsWeightUnder = (rules: readonly Clarification[]) => (line: UnresolvedWeightLine) =>
  !ruleAllowsCountedLineWithoutWeight(rules, line);

/** Åpne datahull per kandidat. Ukjent kandidat/oppskrift gir ingen oppføring. */
export async function loadRecipeDataGapsByCandidate(
  candidateIds: readonly string[],
  gapState?: IngredientGapState,
): Promise<Map<string, RecipeDataGap[]>> {
  const recipes = candidateIds.flatMap((candidateId): [string, Recipe][] => {
    const recipe = loadCandidateRecipe(candidateId);
    return recipe ? [[candidateId, recipe]] : [];
  });
  return measureRecipeDataGaps(recipes, gapState);
}

/** Åpne datahull per oppskrift i fil-køen, til den manuelle seeden (#742). Ukjent oppskrift gir ingen oppføring. */
export async function loadRecipeDataGapsByRecipe(
  recipeIds: readonly string[],
): Promise<Map<string, RecipeDataGap[]>> {
  const recipesById = pipelineRecipesById();
  return measureRecipeDataGaps(
    recipeIds.flatMap((id): [string, Recipe][] => {
      const recipe = recipesById.get(id);
      return recipe ? [[id, recipe]] : [];
    }),
  );
}

/** Åpne datahull for hver oppskrift, på nøkkelen kalleren gir. */
async function measureRecipeDataGaps(
  recipes: readonly (readonly [key: string, recipe: Recipe])[],
  gapState?: IngredientGapState,
): Promise<Map<string, RecipeDataGap[]>> {
  const result = new Map<string, RecipeDataGap[]>();
  if (recipes.length === 0) return result;
  const [{ all, closedKeys, open }, borrowExpansion, rules, displayOverrides] = await Promise.all([
    gapState ?? loadIngredientGapState(),
    loadActiveBorrowExpansion(),
    loadDecidedClarificationRules(),
    loadActiveDisplayOverrides(),
  ]);
  const needsWeight = needsWeightUnder(rules);
  const recipesById = pipelineRecipesById();
  const gapByIngredientId = new Map(open.map((gap) => [gap.ingredientId, gap] as const));
  const isLasting = (ingredientId: string) => {
    const gap = gapByIngredientId.get(ingredientId);
    return gap !== undefined && isLastingWelfareGap(gap, rules);
  };
  // Ingrediensene uten velferdsdata som skåren tar høyde for, målt med samme data som nettsiden.
  const handledWelfareIds = async (recipe: Recipe): Promise<ReadonlySet<string>> => {
    const [welfare, adminEvidence] = await Promise.all([
      loadActiveWelfareExpansion(),
      loadActiveAdminEvidenceExpansion(),
    ]);
    const view = pipelineRecipeView(
      recipe,
      borrowExpansion,
      recipesById,
      welfare.welfareEvidenceByIngredientId,
      undefined,
      undefined,
      adminEvidence,
      displayOverrides,
    );
    return new Set(view.welfareGapIngredientIds);
  };
  for (const [key, recipe] of recipes) {
    const dataGaps = recipeDataGapsWithClosed(
      ingredientIdsWithSubRecipes(recipe, recipesById),
      all,
      closedKeys,
      recipeClosedGaps(recipe, closedKeys, borrowExpansion, recipesById, displayOverrides),
      recipeUnresolvedWeightLines(recipe, borrowExpansion, recipesById, displayOverrides).filter(
        needsWeight,
      ),
    );
    const lacksWelfare = dataGaps.some((gap) => gap.dimension === "welfare");
    result.set(key, [
      ...(lacksWelfare
        ? withoutHandledWelfareGaps(dataGaps, await handledWelfareIds(recipe), isLasting)
        : dataGaps),
      ...servingsDataGap(recipe),
    ]);
  }
  return result;
}

/**
 * Posisjonene til linjene i en kandidat som fortsatt mangler vekt de trenger, målt nå med samme regler og data
 * som nettsiden (#582). `null` når oppskriften ikke kan leses.
 */
export async function loadUnresolvedWeightPositions(
  candidateId: string,
): Promise<ReadonlySet<number> | null> {
  const recipe = loadCandidateRecipe(candidateId);
  if (!recipe) return null;
  const [borrowExpansion, displayOverrides, rules] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadActiveDisplayOverrides(),
    loadDecidedClarificationRules(),
  ]);
  return new Set(
    recipeUnresolvedWeightLines(recipe, borrowExpansion, pipelineRecipesById(), displayOverrides)
      .filter(needsWeightUnder(rules))
      .map((line) => line.linePosition),
  );
}

/** Hva linjen får av å kobles til en underoppskrift, målt med samme data som nettsiden (#758). */
export async function loadSubRecipeLinkPreview(
  recipe: Recipe,
  linePosition: number,
  subRecipeId: string,
): Promise<ReturnType<typeof previewSubRecipeLink>> {
  const [borrowExpansion, displayOverrides] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadActiveDisplayOverrides(),
  ]);
  return previewSubRecipeLink(
    recipe,
    linePosition,
    subRecipeId,
    borrowExpansion,
    pipelineRecipesById(),
    displayOverrides,
  );
}

/**
 * Oppskriftene (titler) der et avklart hull likevel står åpent, fordi de bruker mer enn avklaringen dekker (#938),
 * per `gapDimensionKey`. `gaps` er hullene som finnes nå. Forkastede oppskrifter teller ikke.
 */
export async function loadReopenedGaps(
  gaps: IngredientGapState["all"],
): Promise<ReadonlyMap<string, string[]>> {
  const result = new Map<string, string[]>();
  const closedKeys = await loadClosedGapKeys();
  const closedGaps = new Set(
    gaps
      .flatMap((gap) =>
        gap.missing.map((dimension) => gapDimensionKey(gap.ingredientId, dimension)),
      )
      .filter((key) => closedKeys.has(key)),
  );
  if (closedGaps.size === 0) return result;
  const [borrowExpansion, displayOverrides] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadActiveDisplayOverrides(),
  ]);
  const recipesById = pipelineRecipesById();
  for (const candidate of loadPipelineAdminData().candidates) {
    const recipe = candidate.status === "rejected" ? undefined : loadCandidateRecipe(candidate.id);
    if (!recipe) continue;
    const closedHere = recipeClosedGaps(
      recipe,
      closedGaps,
      borrowExpansion,
      recipesById,
      displayOverrides,
    );
    for (const key of closedGaps) {
      if (!closedHere.has(key)) result.set(key, [...(result.get(key) ?? []), recipe.title]);
    }
  }
  return result;
}

/** Åpne datahull for én kandidat (tom liste = publiseringsklar på data). */
export async function loadRecipeDataGaps(candidateId: string): Promise<RecipeDataGap[]> {
  return (await loadRecipeDataGapsByCandidate([candidateId])).get(candidateId) ?? [];
}

/** Dekningen nettappen har målt, i den formen `resumeStatus` trenger. */
export interface MeasuredCoverage {
  /** Ingrediensene som er målt. Et utkast som ikke er vurdert ennå, er ikke med. */
  measuredIds: ReadonlySet<string>;
  /** Alle datahull, også de avklarte, som `gapDimensionKey`. */
  gapKeys: ReadonlySet<string>;
  /** Hullene som er avklart som «ikke aktuelt» i oppskriften (ADR 0178, `recipeClosedGaps`). */
  closedKeysIn: (recipe: Recipe) => ReadonlySet<string>;
  /** Avgjørelsene om nye ingredienser (ADR 0180). */
  decisions: readonly IngredientReviewDecision[];
}

/** Om en tilbakeholdt oppskrift kan gå videre, og hva den ellers mangler. */
export interface ResumeStatus {
  ready: boolean;
  /** Tom når oppskriften er klar. */
  missing: Array<{ ingredientId: string; lacks: "nutrition" | "weight" }>;
}

/**
 * Ville en tilbakeholdt oppskrift gått videre i en ny kjøring? Samme regel som pipelinen
 * (`isRecipeHeldBack`), målt med nettappens egne data. Et sammenslått utkast pekes om først, så vekt,
 * næring og klima måles på samme ingrediens. `unresolvedWeight` gir linjene uten beregnbar vekt.
 * Pipelinen avgjør til slutt; her velges bare hvem det er verdt å kjøre. Ren funksjon.
 */
export function resumeStatus(
  recipe: Recipe,
  unresolvedWeight: (recipe: Recipe) => readonly Pick<UnresolvedWeightLine, "ingredientId">[],
  coverage: MeasuredCoverage,
): ResumeStatus {
  const resolve = resolveMergedIngredients(coverage.decisions);
  const merged: Recipe = {
    ...recipe,
    ingredients: recipe.ingredients.map((line) => ({
      ...line,
      ingredientId: resolve(line.ingredientId),
    })),
  };
  const closedKeys = coverage.closedKeysIn(merged);
  const unresolvedWeightIds = new Set(unresolvedWeight(merged).map((line) => line.ingredientId));
  const substantial = merged.ingredients.filter(isSubstantialLine);
  const lines = substantial.map((line): LineReadiness => {
    // En underoppskrift er publisert og har egne data (ADR 0120).
    if (line.subRecipeId !== undefined) {
      return {
        massResolvable: true,
        hasNutrition: true,
        hasEnvironment: true,
        nutritionNotNeeded: false,
      };
    }
    const id = line.ingredientId;
    const has = (dimension: "nutrition" | "environment") =>
      coverage.measuredIds.has(id) && !coverage.gapKeys.has(gapDimensionKey(id, dimension));
    return {
      massResolvable: !unresolvedWeightIds.has(id),
      hasNutrition: has("nutrition"),
      hasEnvironment: has("environment"),
      nutritionNotNeeded: closedKeys.has(gapDimensionKey(id, "nutrition")),
    };
  });
  if (!isRecipeHeldBack(lines)) return { ready: true, missing: [] };
  // Vekten holder bare igjen når ingen linje kan skåres.
  const noScore = !lines.some(lineGivesScore);
  const missing: ResumeStatus["missing"] = substantial.flatMap(({ ingredientId }, index) => [
    ...(lineLacksNutrition(lines[index]!) ? [{ ingredientId, lacks: "nutrition" as const }] : []),
    ...(noScore && !lines[index]!.massResolvable
      ? [{ ingredientId, lacks: "weight" as const }]
      : []),
  ]);
  return { ready: false, missing };
}

/** Om hver av de tilbakeholdte kandidatene kan gå videre nå. Ukjent oppskrift gir ingen oppføring. */
export async function loadResumeStatus(
  candidateIds: readonly string[],
): Promise<Map<string, ResumeStatus>> {
  const result = new Map<string, ResumeStatus>();
  if (candidateIds.length === 0) return result;
  const [measured, closedKeys, decisions, borrowExpansion, displayOverrides] = await Promise.all([
    measureIngredientGaps(),
    loadClosedGapKeys(),
    loadIngredientReviewDecisions(),
    loadActiveBorrowExpansion(),
    loadActiveDisplayOverrides(),
  ]);
  const recipesById = pipelineRecipesById();
  const coverage: MeasuredCoverage = {
    measuredIds: measured.measuredIds,
    gapKeys: new Set(
      measured.gaps.flatMap((gap) =>
        gap.missing.map((dimension) => gapDimensionKey(gap.ingredientId, dimension)),
      ),
    ),
    closedKeysIn: (recipe) =>
      recipeClosedGaps(recipe, closedKeys, borrowExpansion, recipesById, displayOverrides),
    decisions,
  };
  for (const candidateId of candidateIds) {
    const recipe = loadCandidateRecipe(candidateId);
    if (!recipe) continue;
    result.set(
      candidateId,
      resumeStatus(
        recipe,
        (merged) =>
          recipeUnresolvedWeightLines(merged, borrowExpansion, recipesById, displayOverrides),
        coverage,
      ),
    );
  }
  return result;
}

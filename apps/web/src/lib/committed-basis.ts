import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  FasitClimateBasis,
  FasitPriceBasis,
  FasitRecipeBasis,
  FasitWelfareBasis,
  canonicalizeDataBorrows,
  type EvidenceItem,
  type FasitSiteRecipe,
  type Recipe,
  type RecipeIngredient,
} from "@etisk-mat/domain";
import { FasitIngredientBasis, matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { activePrices } from "@/data/active-prices";
import { appAdminEvidenceExpansion } from "@/data/admin-evidence-expansion";
import { expandStoredBorrows } from "@/data/ingredient-data-borrow";
import {
  canonicalIngredientId,
  ingredientIdentity,
  onCanonicalIngredientId,
} from "@/data/ingredient-id-bridge";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { ingredientByIdFor, pipelineRecipeView, type RecipeView } from "@/lib/recipe-data";
import { closedGapKeys } from "@/lib/supabase/gap-not-applicable";
import { toNutritionSnapshotEntries } from "@/lib/supabase/ingredient-nutrition-snapshots";
import { withStandardMeal } from "@/lib/whole-meal";
import { welfareExpansionFrom } from "@/lib/supabase/ingredient-welfare-source";

/**
 * Oppskriftsberegningen med grunnlaget fra databasen, lest fra de committede eksportene i
 * `docs/scoring/fasit/grunnlag/`. Gir de samme tallene som nettstedet uten tilgang til databasen (#628, #635,
 * #884). Bare for tester og skript i Node, aldri for nettstedet.
 */

export const FASIT_DIR = fileURLToPath(new URL("../../../../docs/scoring/fasit/", import.meta.url));

function readBasis(name: string): unknown {
  return JSON.parse(readFileSync(`${FASIT_DIR}grunnlag/${name}`, "utf8"));
}

const priceBasis = FasitPriceBasis.parse(readBasis("prisrader.json"));
/** Prisene gjelder dagen de ble eksportert, så nye måneder i SSB-indeksen ikke endrer tallene. */
export const pricesExportedAt = priceBasis.exportedAt;
const prices = activePrices(priceBasis.snapshots, { now: new Date(pricesExportedAt) });
const adminEvidence = appAdminEvidenceExpansion(
  FasitClimateBasis.parse(readBasis("klimabevis.json")).evidence,
);
const ingredientBasis = FasitIngredientBasis.parse(readBasis("ingredienser.json"));
const borrowExpansion = expandStoredBorrows({
  borrows: canonicalizeDataBorrows(ingredientBasis.dataBorrows, ingredientIdentity),
  deletedIngredientIds: new Set(ingredientBasis.deletedIngredientIds.map(canonicalIngredientId)),
  nutritionSnapshots: toNutritionSnapshotEntries(
    onCanonicalIngredientId(ingredientBasis.nutritionSnapshots, (row) => row.usedFor),
  ),
});
const welfare = welfareExpansionFrom(
  onCanonicalIngredientId(FasitWelfareBasis.parse(readBasis("dyrevelferd.json")).welfareSources),
);
const closedGaps = closedGapKeys(ingredientBasis.notApplicableGaps);

/** Oppskriftene med fasit slik leseren får dem, med redaktørendringer. */
export const siteRecipes = FasitRecipeBasis.parse(readBasis("oppskrifter.json")).recipes;

/** De publiserte oppskriftene i filene. */
export const corpus = loadFallbackRecipes();
const recipesById = new Map<string, Recipe>(corpus.map((recipe) => [recipe.id, recipe]));

/** Appens beregning med databasegrunnlaget. */
export function committedRecipeView(recipe: Recipe): RecipeView {
  return withStandardMeal(recipe, (dish) =>
    pipelineRecipeView(
      dish,
      borrowExpansion,
      recipesById,
      welfare.welfareEvidenceByIngredientId,
      undefined,
      prices,
      adminEvidence,
      undefined,
      closedGaps,
    ),
  );
}

/** Ingrediensene oppskriftene er regnet med. */
export const committedIngredients = ingredientByIdFor(borrowExpansion);
/** Nærings- og miljøbevisene oppskriftene er regnet med. */
export const committedEvidence = (ingredientId: string): EvidenceItem[] => [
  ...matvaretabellenImport.evidence.filter(({ subjectId }) => subjectId === ingredientId),
  ...(adminEvidence.evidenceByIngredientId.get(ingredientId) ?? []),
  ...(borrowExpansion.borrowedHealthEvidenceByIngredientId.get(ingredientId) ?? []),
];
/** Oppskriftene en linje kan vise til (underoppskrifter). */
export const committedRecipesById: ReadonlyMap<string, Recipe> = recipesById;
/** Omregningen fra tørr til kokt vare, slik appen bruker den. */
export const committedCookedForm = (ingredientId: string) =>
  committedIngredients.get(ingredientId)?.cookedForm;

const LIVE_CATALOG = fileURLToPath(
  new URL("../../../../data/pipeline/live-catalog-allowlist.json", import.meta.url),
);
/** Slettet fra nettstedet av en administrator (`recipe_admin_state`), men står fortsatt i katalogen. */
const DELETED_ON_SITE: ReadonlySet<string> = new Set(["recipe-speilegg"]);

/**
 * Linjene leseren får, med fil-id-er. `gramPerServing` er ikke med i eksporten, og følger med fra fila når linjen
 * gjelder samme ingrediens.
 */
function siteLines(site: FasitSiteRecipe, file: Recipe): RecipeIngredient[] {
  return site.ingredients.map((line, index) => {
    const ingredientId = canonicalIngredientId(line.ingredientId);
    const own = file.ingredients[index];
    return {
      ...(own?.ingredientId === ingredientId && own.gramPerServing !== undefined
        ? { gramPerServing: own.gramPerServing }
        : {}),
      ...line,
      ingredientId,
    };
  });
}

/**
 * Rettene leseren ser på nettstedet. Porsjoner og linjer kommer fra eksporten når retten er med der: en ny kjøring
 * kan ha byttet varer i fila før den nye versjonen er gjort synlig. Andre retter leses fra fila.
 */
export function committedSiteRecipes(): Recipe[] {
  const { recipeIds } = JSON.parse(readFileSync(LIVE_CATALOG, "utf8")) as { recipeIds: string[] };
  const live = new Set(recipeIds.filter((id) => !DELETED_ON_SITE.has(id)));
  const siteBySlug = new Map(siteRecipes.map((site) => [site.slug, site]));
  return corpus
    .filter(({ id }) => live.has(id))
    .map((recipe) => {
      const site = siteBySlug.get(recipe.slug);
      return site
        ? { ...recipe, servings: site.servings, ingredients: siteLines(site, recipe) }
        : recipe;
    });
}

/** De samme rettene med appens tall. */
export const committedSiteViews = (): RecipeView[] =>
  committedSiteRecipes().map(committedRecipeView);

import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient } from "@etisk-mat/domain";
import { scoreState } from "@etisk-mat/ui";
import type { RecipeListItem } from "@/components/RecipesList";
import { recipeViews } from "@/lib/recipe-data";
import { aliasesFor, ingredients } from "@/data/ingredients";

/* Felles, serialiserbare søkedata for oppskrifter og ingredienser. Brukes både av
   oppskriftslisten og den samlede søkesiden (/sok). */

/** Oppskrifter som flate listeelementer med ferdigbygd søketekst. */
export const recipeListItems: RecipeListItem[] = recipeViews.map((recipe) => {
  const health = scoreState(recipe.scores.find((s) => s.dimension === "health"));
  return {
    slug: recipe.slug,
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    totalTimeMinutes: recipe.totalTimeMinutes,
    pricePerServingNok: recipe.pricePerServingNok,
    priceRangeLowNok: recipe.priceRangeLowNok,
    priceRangeHighNok: recipe.priceRangeHighNok,
    energyPerServingKcal: recipe.energyPerServingKcal,
    tags: recipe.tags,
    scores: recipe.scores,
    dietChips: recipe.dietChips,
    rating: recipe.rating ? { average: recipe.rating.average, count: recipe.rating.count } : undefined,
    healthValue: health.value ?? null,
    healthKind: health.kind,
    hasNutrition: recipe.nutritionRows != null,
    searchText: [
      recipe.title,
      recipe.description ?? "",
      recipe.tags.join(" "),
      recipe.ingredients.map((ingredient) => ingredient.name).join(" "),
    ]
      .join(" ")
      .toLowerCase(),
  };
});

/** Én søkbar ingrediens (navn + synonymer + kategori). */
export interface IngredientSearchItem {
  slug: string;
  name: string;
  /** Undertekst på kortet: synonymer hvis de finnes, ellers kategorinavnet. */
  sub: string;
  searchText: string;
}

/** Gjør en ingrediens (statisk eller fra databasen) om til et søkbart listeelement. */
export function toIngredientSearchItem(ingredient: Ingredient): IngredientSearchItem {
  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  const categoryLabel = INGREDIENT_CATEGORY_LABELS_NB[ingredient.category];
  return {
    slug: ingredient.slug,
    name: ingredient.canonicalName,
    sub: aliases.length > 0 ? aliases.join(", ") : categoryLabel,
    searchText: [ingredient.canonicalName, ...aliases, categoryLabel].join(" ").toLowerCase(),
  };
}

export const ingredientSearchItems: IngredientSearchItem[] = ingredients.map(toIngredientSearchItem);

import {
  INGREDIENT_CATEGORY_LABELS_NB,
  detectAllergensKeepingImported,
  mergeAllergens,
} from "@etisk-mat/domain";
import type { Allergen, Ingredient } from "@etisk-mat/domain";
import { scoreState } from "@etisk-mat/ui";
import type { RecipeListItem } from "@/components/RecipesList";
import { importedIngredientById, type RecipeView } from "@/lib/recipe-data";
import { aliasesFor } from "@/data/ingredients";
import { loadIngredientCatalogue } from "@/data/ingredient-catalogue";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";

/* Felles, serialiserbare søkedata for oppskrifter og ingredienser. Brukes både av
   oppskriftslisten og den samlede søkesiden (/sok). */

/** Gjør en oppskrifts-visningsmodell om til et flatt listeelement med ferdigbygd søketekst. */
/**
 * Allergenene en oppskrift inneholder = union av ingrediensenes allergener. Utledes DETERMINISTISK
 * fra navn/kategori (+ synonymer), eller fra ingrediensens eksplisitte fasit når den finnes. Delt av
 * oppskriftslista/søket, forsiden og «Hva kan jeg lage».
 */
export function recipeAllergens(recipe: RecipeView): Allergen[] {
  return mergeAllergens(
    recipe.ingredients.map((line) => {
      const imported = importedIngredientById(line.ingredientId);
      return detectAllergensKeepingImported(
        {
          canonicalName: line.name,
          category: line.category,
          aliases: aliasesFor(line.ingredientId).map((alias) => alias.alias),
          allergens: line.allergens,
        },
        imported && { canonicalName: imported.canonicalName, category: imported.category },
      );
    }),
  );
}

export function toRecipeListItem(recipe: RecipeView): RecipeListItem {
  const health = scoreState(recipe.scores.find((s) => s.dimension === "health"));
  const ingredientIds = [...new Set(recipe.ingredients.map((line) => line.ingredientId))];
  const allergens = recipeAllergens(recipe);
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
    rating: recipe.rating
      ? { average: recipe.rating.average, count: recipe.rating.count }
      : undefined,
    healthValue: health.value ?? null,
    searchText: [
      recipe.title,
      recipe.description ?? "",
      recipe.tags.join(" "),
      recipe.ingredients.map((ingredient) => ingredient.name).join(" "),
    ]
      .join(" ")
      .toLowerCase(),
    ingredientIds,
    allergens,
  };
}

/** Én søkbar ingrediens (navn + synonymer + kategori). */
export interface IngredientSearchItem {
  /** Stabil ingrediens-id (for å lagre i «unngå»-lista). */
  id: string;
  slug: string;
  name: string;
  /** Undertekst på kortet: synonymer hvis de finnes, ellers kategorinavnet. */
  sub: string;
  searchText: string;
  /** Miniatyrbilde (ADR 0150) – satt av kallerne som har lastet bildekartet. */
  imageUrl?: string;
}

/** Gjør en ingrediens om til et søkbart listeelement. */
function toIngredientSearchItem(ingredient: Ingredient): IngredientSearchItem {
  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  const categoryLabel = INGREDIENT_CATEGORY_LABELS_NB[ingredient.category];
  return {
    id: ingredient.id,
    slug: ingredient.slug,
    name: ingredient.canonicalName,
    sub: aliases.length > 0 ? aliases.join(", ") : categoryLabel,
    searchText: [ingredient.canonicalName, ...aliases, categoryLabel].join(" ").toLowerCase(),
  };
}

/**
 * Søkbare ingredienser med redaktørens navn, kategori, bilde og slettinger, for denne forespørselen.
 *  - `catalogue`: alt som har en ingrediensside (søket),
 *  - `published`: ingrediensene i publiserte oppskrifter (velgere for allergener, bytteregler og kurven).
 */
export async function loadIngredientSearchItems(
  scope: "catalogue" | "published",
): Promise<IngredientSearchItem[]> {
  const ingredients = await (scope === "catalogue"
    ? loadIngredientCatalogue()
    : loadPublishedIngredients());
  return withIngredientImages(ingredients.map(toIngredientSearchItem));
}

/**
 * Setter miniatyrbilde (ADR 0150) på hvert element, når ingrediensen har ett. Server-only (leser
 * bildekartet fra Supabase) – brukes av sidene som gir søkbare ingredienser videre til en flate som
 * viser dem (søket, ingrediens-søkeplukkeren i allergen-/bytte-preferansene).
 */
async function withIngredientImages(
  items: readonly IngredientSearchItem[],
): Promise<IngredientSearchItem[]> {
  const images = await loadAllEntityImages();
  return items.map((item) => {
    const imageUrl = resolveEntityImageUrl(images, "ingredient", item.id);
    return imageUrl ? { ...item, imageUrl } : item;
  });
}

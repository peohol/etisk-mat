import type { PantryIngredient, PantryRecipe } from "@/components/PantryMatcher";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { loadIngredientSearchItems } from "@/lib/search-data";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";

/** Ingrediensene man kan huke av, og oppskriftene som kan foreslås ut fra dem. */
export async function loadPantry() {
  // Kurvens ingredienser = ingrediens-katalogen, dvs. ingrediensene i de publiserte oppskriftene
  // (delt kilde med "Ingredienser"-modulen). Slik viser de to modulene alltid nøyaktig samme sett,
  // og kurven får samme kategori som ingrediensvisningen ellers (for gruppering i UI-et).
  const pantryIngredients: PantryIngredient[] = (await loadPublishedIngredients()).map(
    (ingredient) => ({
      id: ingredient.id,
      name: ingredient.canonicalName,
      category: ingredient.category,
    }),
  );

  // Bare oppskrifter der ALLE ingredienser er valgbare i kurven. Inkluderer admin-godkjente
  // (ADR 0082), men ikke skjulte/slettede (ADR 0085).
  const selectableIds = new Set(pantryIngredients.map((ingredient) => ingredient.id));
  const images = await loadAllEntityImages();
  const pantryRecipes: PantryRecipe[] = (await loadVisibleRecipeViews())
    .filter((recipe) => recipe.ingredients.every((line) => selectableIds.has(line.ingredientId)))
    .map((recipe) => ({
      id: recipe.id,
      title: recipe.title,
      slug: recipe.slug,
      allergens: recipe.allergens,
      ingredients: recipe.ingredients.map((line) => ({
        ingredientId: line.ingredientId,
        optional: line.optional,
      })),
      imageUrl: resolveEntityImageUrl(images, "recipe", recipe.id) ?? undefined,
    }));

  return {
    ingredients: pantryIngredients,
    recipes: pantryRecipes,
    searchIngredients: await loadIngredientSearchItems("published"),
  };
}

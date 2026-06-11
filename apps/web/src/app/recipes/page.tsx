import type { Metadata } from "next";
import { scoreState } from "@etisk-mat/ui";
import { recipeViews } from "@/lib/recipe-data";
import { RecipesList } from "@/components/RecipesList";
import type { RecipeListItem } from "@/components/RecipesList";
import { loadPreferences } from "@/app/konto/preferences-actions";
import type { PersistedPreferences } from "@/lib/preferences/types";

export const metadata: Metadata = {
  title: "Oppskrifter – Etisk Mat",
};

const items: RecipeListItem[] = recipeViews.map((recipe) => {
  const health = scoreState(recipe.scores.find((s) => s.dimension === "health"));
  return {
    slug: recipe.slug,
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    totalTimeMinutes: recipe.totalTimeMinutes,
    pricePerServingNok: recipe.pricePerServingNok,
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

// Leser ev. innlogget brukers lagrede filtre – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  // Innlogget brukers serverlagrede preferanser (null → klienten bruker localStorage).
  const userPrefs = await loadPreferences();
  const isLoggedIn = userPrefs !== null;
  const serverInitial: PersistedPreferences | null = userPrefs
    ? {
        pantryIngredientIds: userPrefs.pantryIngredientIds,
        ingredients: userPrefs.ingredients,
        recipeFilters: userPrefs.recipeFilters,
      }
    : null;
  return (
    <RecipesList
      items={items}
      initialQuery={q ?? ""}
      isLoggedIn={isLoggedIn}
      serverInitial={serverInitial}
    />
  );
}

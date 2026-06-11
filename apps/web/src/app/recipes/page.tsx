import type { Metadata } from "next";
import { scoreState } from "@etisk-mat/ui";
import { recipeViews } from "@/lib/recipe-data";
import { RecipesList } from "@/components/RecipesList";
import type { Filters, RecipeListItem } from "@/components/RecipesList";
import { loadPreferences } from "@/app/konto/preferences-actions";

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
  // Innlogget brukers lagrede standardfiltre (null om ikke innlogget/konfigurert).
  const preferences = await loadPreferences();
  const saved = preferences?.recipeFilters;
  const initialFilters: Partial<Filters> | undefined = saved
    ? {
        sort: saved.sort,
        meals: saved.meals,
        minHealth: saved.minHealth,
        onlySourced: saved.onlySourced,
        hidePreliminary: saved.hidePreliminary,
      }
    : undefined;
  return <RecipesList items={items} initialQuery={q ?? ""} initialFilters={initialFilters} />;
}

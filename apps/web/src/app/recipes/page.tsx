import type { Metadata } from "next";
import { scoreState } from "@etisk-mat/ui";
import { recipeViews } from "@/lib/recipe-data";
import { RecipesList } from "@/components/RecipesList";
import type { RecipeListItem } from "@/components/RecipesList";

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

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  return <RecipesList items={items} initialQuery={q ?? ""} />;
}

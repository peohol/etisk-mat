import type { Metadata } from "next";
import { RecipesList } from "@/components/RecipesList";
import { toRecipeListItem } from "@/lib/search-data";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { loadPreferences } from "@/app/konto/preferences-actions";
import type { PersistedPreferences } from "@/lib/preferences/types";

export const metadata: Metadata = {
  title: "Oppskrifter – Etisk mat",
};

// Leser ev. innlogget brukers lagrede filtre – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  // Inkluderer oppskrifter admin har godkjent i appen (ADR 0082), så de vises uten ny deploy.
  const items = await withLiveRatings((await publishedRecipeViews()).map(toRecipeListItem));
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

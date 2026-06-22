import type { Metadata } from "next";
import { RecipesList } from "@/components/RecipesList";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { ingredientSearchItems } from "@/lib/search-data";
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
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const visibleItems = await loadVisibleRecipeListItems();
  // Ekte brukervurderinger til kortene (snitt + antall), hentet i ett batch-kall.
  const items = await withLiveRatings(visibleItems);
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
      ingredients={ingredientSearchItems}
    />
  );
}

import type { Metadata } from "next";
import { SearchResults } from "@/components/SearchResults";
import { ingredientSearchItems, toIngredientSearchItem } from "@/lib/search-data";
import type { IngredientSearchItem } from "@/lib/search-data";
import { getLiveIngredients } from "@/data/live-ingredients";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";
import { loadPreferences } from "@/app/konto/preferences-actions";
import type { PersistedPreferences } from "@/lib/preferences/types";

export const metadata: Metadata = {
  title: "Søk – Etisk mat",
  description: "Søk i både oppskrifter og ingredienser.",
};

// Leser databaseingredienser per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;

  // Ekte brukervurderinger til oppskriftskortene (snitt + antall), hentet i ett batch-kall.
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const recipes = await withLiveRatings(await loadVisibleRecipeListItems());

  // Kildebelagte ingredienser fra databasen skal også være søkbare (som på Ingredienser-fanen).
  // Statiske ingredienser vinner ved slug-kollisjon, slik ingrediens-detaljsiden også gjør.
  const live = await getLiveIngredients();
  const staticSlugs = new Set(ingredientSearchItems.map((item) => item.slug));
  const liveItems =
    live.status === "ok"
      ? live.items
          .map(({ ingredient }) => toIngredientSearchItem(ingredient))
          .filter((item) => !staticSlugs.has(item.slug))
      : [];

  // Miniatyrbilder (ADR 0150) på ingredienstreffene, samme oppslag som Ingredienser-fanen.
  const images = await loadAllEntityImages();
  const withImage = (item: IngredientSearchItem): IngredientSearchItem => {
    const imageUrl = resolveEntityImageUrl(images, "ingredient", item.id);
    return imageUrl ? { ...item, imageUrl } : item;
  };

  // Innlogget brukers serverlagrede preferanser (null → klienten bruker localStorage) – for at
  // allergen-/ingrediensfilteret skal gjelde i søket på samme måte som i oppskriftslista.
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
    <SearchResults
      recipes={recipes}
      ingredients={[...ingredientSearchItems, ...liveItems].map(withImage)}
      initialQuery={q ?? ""}
      isLoggedIn={isLoggedIn}
      serverInitial={serverInitial}
    />
  );
}

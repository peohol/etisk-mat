// Server-side lasting av forhåndsvisningsindeksen for søket (favoritter + oppskrifter + ingredienser).
//
// VIKTIG: Importerer server-only-moduler (live-ingredienser via service-role, favoritter via auth) og
// skal ALDRI importeres fra en klientkomponent. Klienten henter dataene via /api/sok/forhandsvisning.
// Speiler datakildene på /sok-siden, men dropper det forhåndsvisningen ikke trenger (live-ratings på
// oppskriftskortene). Kaster aldri på manglende favoritter/Supabase – da blir bare den gruppen tom.

import { getLiveIngredients } from "@/data/live-ingredients";
import { listMyFavorites } from "@/lib/favorites/favorites";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { ingredientSearchItems, toIngredientSearchItem } from "@/lib/search-data";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";
import type {
  SearchPreviewData,
  SearchPreviewFavorite,
  SearchPreviewIngredient,
  SearchPreviewRecipe,
} from "@/lib/search-preview";

export async function loadSearchPreviewData(): Promise<SearchPreviewData> {
  if (typeof window !== "undefined") {
    throw new Error("loadSearchPreviewData er kun server-side.");
  }

  // Synlige oppskrifter (publiserte + admin-godkjente minus skjulte) – samme kilde som /sok, men kun
  // de feltene en forslagsrad trenger.
  const recipes: SearchPreviewRecipe[] = (await loadVisibleRecipeListItems()).map((item) => ({
    slug: item.slug,
    title: item.title,
    description: item.description,
    searchText: item.searchText,
    imageUrl: item.imageUrl,
  }));

  // Kildebelagte databaseingredienser legges til de statiske, akkurat som søkesiden. Statiske vinner
  // ved slug-kollisjon.
  const live = await getLiveIngredients();
  const staticSlugs = new Set(ingredientSearchItems.map((item) => item.slug));
  const liveItems =
    live.status === "ok"
      ? live.items
          .map(({ ingredient }) => toIngredientSearchItem(ingredient))
          .filter((item) => !staticSlugs.has(item.slug))
      : [];
  // Miniatyrbilder (ADR 0150) på ingrediensforslagene, samme oppslag som Ingredienser-fanen/søket.
  const images = await loadAllEntityImages();
  const ingredients: SearchPreviewIngredient[] = [...ingredientSearchItems, ...liveItems].map(
    (item) => {
      const imageUrl = resolveEntityImageUrl(images, "ingredient", item.id);
      return imageUrl ? { ...item, imageUrl } : item;
    },
  );

  // Favoritter får motpartens søketekst og bilde (slått opp på href), så et favoritt-treff matcher på
  // mer enn bare tittelen (f.eks. en ingrediens i oppskriften) og viser samme miniatyr. Faller tilbake
  // til tittelen ved manglende motpart. Favoritter uten lenke (ukjent/slettet subjekt) hoppes over –
  // de kan ikke navigeres til.
  const searchTextByHref = new Map<string, string>();
  const imageUrlByHref = new Map<string, string>();
  for (const recipe of recipes) {
    searchTextByHref.set(`/oppskrifter/${recipe.slug}`, recipe.searchText);
    if (recipe.imageUrl) imageUrlByHref.set(`/oppskrifter/${recipe.slug}`, recipe.imageUrl);
  }
  for (const ingredient of ingredients) {
    searchTextByHref.set(`/ingredienser/${ingredient.slug}`, ingredient.searchText);
    if (ingredient.imageUrl)
      imageUrlByHref.set(`/ingredienser/${ingredient.slug}`, ingredient.imageUrl);
  }
  const favorites: SearchPreviewFavorite[] = ((await listMyFavorites()) ?? []).flatMap(
    (favorite) =>
      favorite.href
        ? [
            {
              kind: favorite.kind,
              title: favorite.title,
              href: favorite.href,
              searchText: searchTextByHref.get(favorite.href) ?? favorite.title.toLowerCase(),
              imageUrl: favorite.imageUrl ?? imageUrlByHref.get(favorite.href),
            },
          ]
        : [],
  );

  return { recipes, ingredients, favorites };
}

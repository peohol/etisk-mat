// Forhåndsvisning av søketreff under søkefeltet (desktop topbar). Denne fila er REN og klient-trygg:
// kun typer + filtreringen, ingen server-/databaseavhengigheter. Selve datalastingen (favoritter +
// ingredienser fra Supabase) ligger i `search-preview-loader.ts` (kun server) og eksponeres for
// klienten via /api/sok/forhandsvisning. Matchingen speiler /sok: substring-treff på en ferdigbygd
// søketekst.

import type { FavoriteKind } from "@etisk-mat/domain";

/** Én oppskrift i forhåndsvisningen (lett utgave av RecipeListItem – kun det raden trenger). */
export interface SearchPreviewRecipe {
  slug: string;
  title: string;
  description?: string;
  /** Ferdigbygd, små bokstaver: tittel + beskrivelse + tagger + ingrediensnavn. */
  searchText: string;
  /** Miniatyrbilde (ADR 0150), når oppskriften har ett. */
  imageUrl?: string;
}

/** Én ingrediens i forhåndsvisningen. */
export interface SearchPreviewIngredient {
  slug: string;
  name: string;
  /** Undertekst på raden: synonymer hvis de finnes, ellers kategorinavnet. */
  sub: string;
  searchText: string;
  /** Miniatyrbilde (ADR 0150), når ingrediensen har ett. */
  imageUrl?: string;
}

/** Én av brukerens favoritter i forhåndsvisningen (oppskrift eller ingrediens). */
export interface SearchPreviewFavorite {
  kind: FavoriteKind;
  title: string;
  href: string;
  /** Motpartens søketekst (slått opp på href), ellers tittelen – så favoritt-treff matcher rikt. */
  searchText: string;
  /** Motpartens miniatyrbilde (slått opp på href), når det finnes (ADR 0150). */
  imageUrl?: string;
}

/** Hele forhåndsvisningsindeksen klienten filtrerer mot (lastes én gang per økt). */
export interface SearchPreviewData {
  recipes: SearchPreviewRecipe[];
  ingredients: SearchPreviewIngredient[];
  favorites: SearchPreviewFavorite[];
}

/** Treffene som faktisk vises, gruppert og kappet. */
export interface SearchPreviewHits {
  favorites: SearchPreviewFavorite[];
  recipes: SearchPreviewRecipe[];
  ingredients: SearchPreviewIngredient[];
}

/** Maks antall rader per gruppe i forhåndsvisningen. */
export const SEARCH_PREVIEW_GROUP_LIMIT = 3;

/** Tom indeks – brukt før noe er lastet. */
export const EMPTY_SEARCH_PREVIEW: SearchPreviewData = {
  recipes: [],
  ingredients: [],
  favorites: [],
};

/**
 * Filtrerer forhåndsvisningen på en delsøkestreng (samme substring-matching som /sok), kapper hver
 * gruppe til `limit`, og holder favoritter ute av oppskrifts-/ingrediensgruppene (dedup på href) – så
 * en favoritt som matcher kun vises i «Favoritter», aldri to ganger rett under hverandre. Tom streng
 * gir ingen treff (forhåndsvisningen vises kun når man har skrevet noe).
 */
export function filterSearchPreview(
  data: SearchPreviewData,
  rawQuery: string,
  limit: number = SEARCH_PREVIEW_GROUP_LIMIT,
): SearchPreviewHits {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return { favorites: [], recipes: [], ingredients: [] };

  const matchingFavorites = data.favorites.filter((item) => item.searchText.includes(query));
  const favoriteHrefs = new Set(matchingFavorites.map((favorite) => favorite.href));

  const recipes = data.recipes
    .filter(
      (item) => item.searchText.includes(query) && !favoriteHrefs.has(`/oppskrifter/${item.slug}`),
    )
    .slice(0, limit);

  const ingredients = data.ingredients
    .filter(
      (item) => item.searchText.includes(query) && !favoriteHrefs.has(`/ingredienser/${item.slug}`),
    )
    .slice(0, limit);

  return { favorites: matchingFavorites.slice(0, limit), recipes, ingredients };
}

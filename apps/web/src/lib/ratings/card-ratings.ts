// Ekte brukervurderinger for oppskriftskortene (forside, oppskriftsliste, søk).
//
// Kortene viser en oppsummering (snitt + antall) til høyre for skåre-ikonene. De ekte stemmene ligger
// i Supabase (user_ratings) og hentes server-side i ett batch-kall (getLiveRecipeRatingsBatch), nøklet
// på fixture-id. Denne hjelperen oversetter til slug (det kortene/listeelementene kjenner) og
// injiserer oppsummeringen i listeelementene. Degraderer til ingen vurdering når Supabase mangler.

import { getLiveRecipeRatingsBatch, type RecipeRatingSummary } from "./live-ratings";
import { publishedRecipeViews } from "@/lib/recipe-data";
import type { RecipeListItem } from "@/components/RecipesList";

/** Henter ekte vurderinger for ALLE oppskrifter i ett kall, nøklet på slug (tomt kart ved feil). */
export async function liveRatingsBySlug(): Promise<Map<string, RecipeRatingSummary>> {
  const recipeIdBySlug = new Map(
    (await publishedRecipeViews()).map((view) => [view.slug, view.id] as const),
  );
  const byFixtureId = await getLiveRecipeRatingsBatch([...recipeIdBySlug.values()]);
  const bySlug = new Map<string, RecipeRatingSummary>();
  for (const [slug, recipeId] of recipeIdBySlug) {
    const summary = byFixtureId.get(recipeId);
    if (summary) bySlug.set(slug, summary);
  }
  return bySlug;
}

/** Injiserer ekte vurderinger (per slug) i listeelementene for kortvisningen. */
export async function withLiveRatings(items: RecipeListItem[]): Promise<RecipeListItem[]> {
  const bySlug = await liveRatingsBySlug();
  if (bySlug.size === 0) return items;
  return items.map((item) => {
    const rating = bySlug.get(item.slug);
    return rating ? { ...item, rating } : item;
  });
}

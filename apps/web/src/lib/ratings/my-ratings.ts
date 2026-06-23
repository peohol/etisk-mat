// Server-side lesing av innlogget brukers EGNE brukervurderinger (user_ratings), beriket med
// oppskriftens tittel/slug for visning på «Brukervurderinger».
//
// Bruker AUTH-klienten (RLS: brukeren leser via user_id-filter). Returnerer null når ikke
// innlogget/konfigurert, og kaster aldri. Vurderinger på oppskrifter som ikke lenger er synlige
// (skjult/slettet, ADR 0085) utelates, slik at lista kun viser retter brukeren kan åpne.

import {
  createFixtureIdToUuidMapper,
  SupabaseUserRatingRepository,
} from "@etisk-mat/repository";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

// Samme deterministiske mapping som dev-seeden (ADR 0049): fixture-id → lagrings-UUID.
const mapRecipeId = createFixtureIdToUuidMapper();

/** Én rad i «Brukervurderinger»: oppskrift + brukerens egen stemme. */
export interface MyRatingItem {
  slug: string;
  title: string;
  href: string;
  /** Brukerens stemme (1–5). */
  stars: number;
  /** ISO-tidspunkt for siste endring (brukes til sortering). */
  updatedAt: string;
}

/**
 * Innlogget brukers egne vurderinger med oppløst oppskriftstittel/-lenke, nyeste først. Null når
 * ikke innlogget/konfigurert eller lesingen feiler.
 */
export async function listMyRatings(): Promise<MyRatingItem[] | null> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return null;

  let ratings;
  try {
    ratings = await SupabaseUserRatingRepository.fromSupabaseClient(client).listForUser(user.id);
  } catch (error) {
    console.error("Feil ved henting av brukervurderinger:", error);
    return null;
  }

  // Aldri vis seed-/eksempelstemmer som egne vurderinger.
  const real = ratings.filter((rating) => !rating.isExampleData);
  if (real.length === 0) return [];

  // recipe_id (lagrings-UUID) → oppskriftsvisning (kun synlige, publiserte/admin-godkjente).
  const visibility = await loadRecipeVisibility();
  const viewByRecipeId = new Map(
    (await publishedRecipeViews())
      .filter((view) => isRecipeSlugVisible(view.slug, visibility))
      .map((view) => [mapRecipeId(view.id), view] as const),
  );

  const items: MyRatingItem[] = [];
  for (const rating of real) {
    const view = viewByRecipeId.get(rating.recipeId);
    if (!view) continue; // skjult/slettet/ukjent oppskrift – utelat fra lista
    items.push({
      slug: view.slug,
      title: view.title,
      href: `/oppskrifter/${view.slug}`,
      stars: rating.stars,
      updatedAt: rating.updatedAt,
    });
  }

  // Nyeste vurdering først.
  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return items;
}

// Server-side lesing av EKTE brukervurderinger (user_ratings) for en oppskrift.
//
// Aggregatet (snitt/antall/fordeling) skal vises for ALLE besøkende, også uinnloggede, men
// RLS-select-policyen på user_ratings gjelder kun `authenticated`. Lesingen bruker derfor
// service-role-klienten (omgår RLS) og skal ALDRI importeres fra en klientkomponent.
//
// Når Supabase ikke er konfigurert (lokalt/CI uten nøkler) returneres null, slik at siden
// degraderer til eksempelvisningen. Reelle feil fanges og logges KUN server-side.

import { aggregateUserRatings, recipeRatingStats } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper, SupabaseUserRatingRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export interface LiveRecipeRatings {
  average: number;
  count: number;
  /** Histogram `[1★..5★]`. */
  distribution: number[];
  /** Innlogget brukers egen stemme (1–5), eller null. */
  ownStars: number | null;
  /** Er en bruker logget inn (og kan stemme)? */
  signedIn: boolean;
}

// Samme deterministiske mapping som dev-seeden (ADR 0049): fixture-id → lagrings-UUID.
const mapRecipeId = createFixtureIdToUuidMapper();

/**
 * Henter brukervurderingene for en oppskrift (på fixture-id, f.eks. `recipe-eggerore-gulrot`).
 * Returnerer null når Supabase ikke er konfigurert eller lesingen feiler – kaster aldri.
 */
export async function getLiveRecipeRatings(
  recipeFixtureId: string,
): Promise<LiveRecipeRatings | null> {
  if (typeof window !== "undefined") {
    throw new Error("getLiveRecipeRatings er kun server-side (service-role).");
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  // Innlogget bruker leses FØR try/catch: cookies()-kallet skal ikke svelges av feilhåndteringen
  // (siden er force-dynamic, så dette er uansett et vanlig request-tidspunkt-kall).
  const user = await getAuthenticatedUser();

  try {
    const recipeId = mapRecipeId(recipeFixtureId);
    const ratings = await SupabaseUserRatingRepository.fromSupabaseClient(admin).listForRecipe(
      recipeId,
    );
    // Vis aldri seed-/eksempelstemmer som ekte statistikk.
    const real = ratings.filter((rating) => !rating.isExampleData);
    const aggregate = aggregateUserRatings(recipeId, real);
    const stats = recipeRatingStats(aggregate);
    const own = user ? real.find((rating) => rating.userId === user.id) : undefined;
    return {
      average: stats.average,
      count: stats.count,
      distribution: [...aggregate.distribution],
      ownStars: own?.stars ?? null,
      signedIn: user !== null,
    };
  } catch (error) {
    // Detaljer kan inneholde interne tabellnavn – logg KUN server-side, vis eksempel-fallback.
    console.error("Feil ved henting av brukervurderinger fra Supabase:", error);
    return null;
  }
}

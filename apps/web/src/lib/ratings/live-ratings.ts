// Server-side lesing av EKTE brukervurderinger (user_ratings) for en oppskrift.
//
// Aggregatet (snitt/antall/fordeling) skal vises for ALLE besøkende, også uinnloggede, men
// RLS-select-policyen på user_ratings gjelder kun `authenticated`. Lesingen bruker derfor
// service-role-klienten (omgår RLS) og skal ALDRI importeres fra en klientkomponent.
//
// Når Supabase ikke er konfigurert (lokalt/CI uten nøkler) returneres null, slik at siden
// degraderer til eksempelvisningen. Reelle feil fanges og logges KUN server-side.

import { aggregateUserRatings, recipeRatingStats, type UserRating } from "@etisk-mat/domain";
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

/** Kort-oppsummering (snitt + antall) av ekte brukervurderinger for en oppskrift. */
export interface RecipeRatingSummary {
  average: number;
  count: number;
}

/**
 * Henter kort-oppsummeringer (snitt/antall) for FLERE oppskrifter i ett databasekall, nøklet på
 * fixture-id. Brukes til å vise vurderingen på oppskriftskortene (forside/liste/søk) uten å gjøre ett
 * kall per kort. Bruker KUN service-role-klienten (ingen cookies/auth), så den er trygg å kalle fra
 * statisk/ISR-renderte sider. Oppskrifter uten ekte stemmer utelates fra resultatet. Returnerer et
 * tomt kart når Supabase ikke er konfigurert eller lesingen feiler – kaster aldri.
 */
export async function getLiveRecipeRatingsBatch(
  recipeFixtureIds: string[],
): Promise<Map<string, RecipeRatingSummary>> {
  const summaries = new Map<string, RecipeRatingSummary>();
  if (typeof window !== "undefined") {
    throw new Error("getLiveRecipeRatingsBatch er kun server-side (service-role).");
  }
  const admin = createSupabaseAdminClient();
  if (!admin || recipeFixtureIds.length === 0) return summaries;

  try {
    // Map fixture-id → lagrings-UUID, og hold på den omvendte koblingen for å nøkle resultatet tilbake.
    const fixtureIdByRecipeId = new Map<string, string>();
    const recipeIds = recipeFixtureIds.map((fixtureId) => {
      const recipeId = mapRecipeId(fixtureId);
      fixtureIdByRecipeId.set(recipeId, fixtureId);
      return recipeId;
    });

    const ratings = await SupabaseUserRatingRepository.fromSupabaseClient(admin).listForRecipes(
      recipeIds,
    );

    // Grupper per oppskrift; hopp over seed-/eksempelstemmer (aldri ekte statistikk).
    const byRecipe = new Map<string, UserRating[]>();
    for (const rating of ratings) {
      if (rating.isExampleData) continue;
      const list = byRecipe.get(rating.recipeId) ?? [];
      list.push(rating);
      byRecipe.set(rating.recipeId, list);
    }

    for (const [recipeId, list] of byRecipe) {
      const stats = recipeRatingStats(aggregateUserRatings(recipeId, list));
      const fixtureId = fixtureIdByRecipeId.get(recipeId);
      if (fixtureId && stats.count > 0) {
        summaries.set(fixtureId, { average: stats.average, count: stats.count });
      }
    }
    return summaries;
  } catch (error) {
    console.error("Feil ved batch-henting av brukervurderinger fra Supabase:", error);
    return summaries;
  }
}

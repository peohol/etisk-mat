import { addDays } from "@etisk-mat/domain";
import { HomeView } from "@/components/HomeView";
import { LEFTOVER_LOOKBACK_DAYS, todayInNorway } from "@/lib/meal-calendar/dates";
import { frontPageDishes, loadPlannedDishes, toCalendarDishes } from "@/lib/meal-calendar/server";
import type { RecipeListItem } from "@/lib/recipe-list";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { toServerPreferences } from "@/lib/preferences/types";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";

function ethicsPriceRatio(item: RecipeListItem): number {
  const ethics = item.scores.find((s) => s.dimension === "ethics")?.value;
  if (ethics == null || !item.pricePerServingNok || item.pricePerServingNok <= 0) return -Infinity;
  return ethics / item.pricePerServingNok;
}

/** Forsiden viser dagens rett og det som er planlagt den neste uka. */
const DAYS_SHOWN = 7;

// Auth leser cookies, så siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const today = todayInNorway();
  const [items, user, userPrefs, planned] = await Promise.all([
    loadVisibleRecipeListItems(),
    isSupabaseAuthConfigured() ? getAuthenticatedUser() : Promise.resolve(null),
    loadPreferences(),
    loadPlannedDishes(addDays(today, -LEFTOVER_LOOKBACK_DAYS), LEFTOVER_LOOKBACK_DAYS + DAYS_SHOWN),
  ]);
  const calendar = planned && frontPageDishes(toCalendarDishes(planned, items), today);
  // Alle synlige som listeelementer (med ekte vurderinger + allergener + miniatyrbilde), sortert
  // etter etikk per krone. FeaturedRecipes (klient) filtrerer bort brukerens allergener/ingredienser
  // og viser de tre øverste.
  const ranked = (await withLiveRatings(items)).sort(
    (a, b) => ethicsPriceRatio(b) - ethicsPriceRatio(a),
  );
  const serverInitial = toServerPreferences(userPrefs);
  return (
    <HomeView
      ranked={ranked}
      serverInitial={serverInitial}
      loggedIn={user !== null}
      canPlan={planned !== null}
      calendar={calendar || null}
      today={today}
    />
  );
}

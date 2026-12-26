import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { loadIngredientSearchItems } from "@/lib/search-data";
import type { PersistedPreferences } from "@/lib/preferences/types";
import { AllergenPreferences } from "@/app/konto/AllergenPreferences";
import { loadPreferences } from "@/app/konto/preferences-actions";

export const metadata: Metadata = {
  title: "Allergener – Etisk mat",
};

// Leser innlogget bruker (cookies) per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function AllergenerPage() {
  const configured = isSupabaseAuthConfigured();
  const user = configured ? await getAuthenticatedUser() : null;

  // Allergen-/ingrediensvalg lagres i brukerpreferansene (Supabase for innloggede, lokalt ellers).
  const userPrefs = user ? await loadPreferences() : null;
  const serverInitial: PersistedPreferences | null = userPrefs
    ? {
        pantryIngredientIds: userPrefs.pantryIngredientIds,
        ingredients: userPrefs.ingredients,
        recipeFilters: userPrefs.recipeFilters,
      }
    : null;

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="ban" size={26} />
            Allergener
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Velg allergener og ingredienser du vil unngå. Retter som har dem, eller der vi ikke kan
            utelukke dem, skjules som standard i oppskriftslista og søket. Du kan alltid vise dem
            igjen.
          </p>
        </div>
      </div>

      <AllergenPreferences
        isLoggedIn={user !== null}
        serverInitial={serverInitial}
        ingredients={await loadIngredientSearchItems("published")}
      />
    </div>
  );
}

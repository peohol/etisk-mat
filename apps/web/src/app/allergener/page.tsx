import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import { loadIngredientSearchItems } from "@/lib/search-data";
import { toServerPreferences } from "@/lib/preferences/types";
import { AllergenPreferences } from "@/app/konto/AllergenPreferences";
import { loadPreferences } from "@/app/konto/preferences-actions";

export const metadata: Metadata = {
  title: "Allergener – Etisk mat",
};

// Leser innlogget bruker (cookies) per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function AllergenerPage() {
  // Allergen-/ingrediensvalg lagres i brukerpreferansene (Supabase for innloggede, lokalt ellers).
  const serverInitial = toServerPreferences(await loadPreferences());

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="allergens" size={26} />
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
        serverInitial={serverInitial}
        ingredients={await loadIngredientSearchItems("published")}
      />
    </div>
  );
}

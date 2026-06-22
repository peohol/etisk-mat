"use client";

import type { Allergen } from "@etisk-mat/domain";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { AllergenExclusionFields } from "@/components/AllergenExclusionFields";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences } from "@/lib/preferences/types";
import type { IngredientSearchItem } from "@/lib/search-data";

/* Allergen-seksjonen på profilen (/konto). Lar innlogget bruker huke av hvilke av de 14 allergenene
   som skal filtreres bort, og legge til egendefinerte ingredienser å unngå – via ingrediens-søket med
   forhåndsvisning (kun ingredienser). Lagres via `usePreferences` (Supabase), og brukes av
   oppskriftslista og søket til å skjule matchende retter som standard. */

export function AllergenPreferences({
  isLoggedIn,
  serverInitial,
  ingredients,
}: {
  isLoggedIn: boolean;
  serverInitial: PersistedPreferences | null;
  ingredients: IngredientSearchItem[];
}) {
  const { prefs, update, remember, setRemember } = usePreferences({ isLoggedIn, serverInitial });

  const excludedAllergens = prefs.ingredients.excludedAllergens ?? [];
  const excludedIngredientIds = prefs.ingredients.excludedIngredientIds ?? [];

  const setIngredients = (patch: Partial<PersistedPreferences["ingredients"]>) =>
    update({ ingredients: { ...prefs.ingredients, ...patch } });

  const toggleAllergen = (allergen: Allergen) =>
    setIngredients({
      excludedAllergens: excludedAllergens.includes(allergen)
        ? excludedAllergens.filter((current) => current !== allergen)
        : [...excludedAllergens, allergen],
    });

  const addIngredient = (id: string) => {
    if (excludedIngredientIds.includes(id)) return;
    setIngredients({ excludedIngredientIds: [...excludedIngredientIds, id] });
  };

  const removeIngredient = (id: string) =>
    setIngredients({ excludedIngredientIds: excludedIngredientIds.filter((current) => current !== id) });

  return (
    <section
      className="em-card em-card--pad"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      <div>
        <h2
          className="em-display"
          style={{ fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}
        >
          <Icon name="allergen" size={18} /> Allergener og ingredienser jeg vil unngå
        </h2>
        <p className="em-muted" style={{ fontSize: 13, marginTop: 6 }}>
          Velg allergener du vil filtrere bort. Retter som inneholder dem skjules som standard i
          oppskriftslista og søket – du kan alltid vise dem igjen.
        </p>
      </div>

      <label className="em-checkrow" style={{ fontSize: 13 }}>
        <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
        Husk valgene mine
      </label>

      <AllergenExclusionFields
        withDescriptions
        ingredients={ingredients}
        excludedAllergens={excludedAllergens}
        excludedIngredientIds={excludedIngredientIds}
        onToggleAllergen={toggleAllergen}
        onAddIngredient={addIngredient}
        onRemoveIngredient={removeIngredient}
      />

      <CaveatBox icon="info">
        Allergenmerkingen utledes automatisk fra ingrediensenes navn og kategori, og kan være
        ufullstendig. Har du en alvorlig allergi, må du alltid sjekke den fullstendige oppskriften og
        produktmerkingen selv.
      </CaveatBox>
    </section>
  );
}

"use client";

import { useState } from "react";
import { ALLERGEN_LABELS_NB } from "@etisk-mat/domain";
import type { Allergen } from "@etisk-mat/domain";
import { Icon, Sheet } from "@etisk-mat/ui";
import { AllergenExclusionFields } from "@/components/AllergenExclusionFields";
import type { IngredientSearchItem } from "@/lib/search-data";

/* Gjenbrukbar «Allergener jeg unngår»-kontroll: viser aktive valg + en «Legg til allergen»-knapp som
   åpner en modal (avkrysning av de 14 allergenene + ingrediens-søk). DELT mellom oppskriftsfilteret
   («Filtrer og sorter») og «Hva kan jeg lage?», så endringer her slår ut begge steder automatisk.

   Komponenten eier KUN modalens åpen/lukket-tilstand. Selve preferansene (excludedAllergens/
   excludedIngredientIds + «husk») eies av forelderens `usePreferences`-instans og sendes inn som
   props, slik at redigering oppdaterer akkurat den siden umiddelbart. */

export function AllergenFilterControl({
  ingredients,
  excludedAllergens,
  excludedIngredientIds,
  onToggleAllergen,
  onAddIngredient,
  onRemoveIngredient,
  remember,
  setRemember,
}: {
  ingredients: IngredientSearchItem[];
  excludedAllergens: Allergen[];
  excludedIngredientIds: string[];
  onToggleAllergen: (allergen: Allergen) => void;
  onAddIngredient: (id: string) => void;
  onRemoveIngredient: (id: string) => void;
  remember: boolean;
  setRemember: (value: boolean) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="emd-rail__group">
      <div className="em-eyebrow">Allergener jeg unngår</div>
      {excludedAllergens.length === 0 && excludedIngredientIds.length === 0 ? (
        <p className="em-faint" style={{ fontSize: 12, margin: "2px 0 8px" }}>
          Du filtrerer ikke bort noen allergener ennå.
        </p>
      ) : (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "2px 0 8px" }}>
          {excludedAllergens.map((allergen) => (
            <span key={allergen} className="em-chip em-chip--neutral">
              {ALLERGEN_LABELS_NB[allergen]}
            </span>
          ))}
          {excludedIngredientIds.length > 0 ? (
            <span className="em-chip em-chip--neutral">
              {excludedIngredientIds.length} ingrediens{excludedIngredientIds.length === 1 ? "" : "er"}
            </span>
          ) : null}
        </div>
      )}
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        onClick={() => setOpen(true)}
        style={{ alignSelf: "flex-start" }}
      >
        <Icon name="plus" size={14} /> Legg til allergen
      </button>

      {open ? (
        <Sheet
          title="Allergener og ingredienser jeg vil unngå"
          subtitle="Retter som inneholder disse skjules som standard."
          centered
          onClose={() => setOpen(false)}
        >
          <AllergenExclusionFields
            ingredients={ingredients}
            excludedAllergens={excludedAllergens}
            excludedIngredientIds={excludedIngredientIds}
            onToggleAllergen={onToggleAllergen}
            onAddIngredient={onAddIngredient}
            onRemoveIngredient={onRemoveIngredient}
          />
          <label className="em-checkrow" style={{ fontSize: 13 }}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            Husk mine preferanser
          </label>
        </Sheet>
      ) : null}
    </div>
  );
}

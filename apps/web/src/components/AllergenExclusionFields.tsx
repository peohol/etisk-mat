"use client";

import { useMemo } from "react";
import { ALLERGEN_DESCRIPTIONS_NB, ALLERGEN_LABELS_NB, ALLERGEN_ORDER } from "@etisk-mat/domain";
import type { Allergen } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { IngredientPicker } from "@/components/IngredientPicker";
import type { IngredientSearchItem } from "@/lib/search-data";

/* Delt, presentasjonelt felt-sett for allergen-/ingrediensutelatelser: avkrysning av de 14
   allergenene + ingrediens-søk med forhåndsvisning + chips for valgte ingredienser. Brukes både på
   profilen (med beskrivelser) og i allergen-modalen i oppskriftsfilteret (kun navn). Tilstanden eies
   av forelderen (via usePreferences). */

export function AllergenExclusionFields({
  ingredients,
  excludedAllergens,
  excludedIngredientIds,
  onToggleAllergen,
  onAddIngredient,
  onRemoveIngredient,
  withDescriptions = false,
}: {
  ingredients: IngredientSearchItem[];
  excludedAllergens: Allergen[];
  excludedIngredientIds: string[];
  onToggleAllergen: (allergen: Allergen) => void;
  onAddIngredient: (id: string) => void;
  onRemoveIngredient: (id: string) => void;
  withDescriptions?: boolean;
}) {
  const nameById = useMemo(
    () => new Map(ingredients.map((item) => [item.id, item.name])),
    [ingredients],
  );

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div>
        <div className="em-eyebrow" style={{ marginBottom: 4 }}>
          De 14 allergenene
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: withDescriptions
              ? "repeat(auto-fill, minmax(230px, 1fr))"
              : "repeat(auto-fill, minmax(136px, 1fr))",
            gap: withDescriptions ? 8 : "0 10px",
          }}
        >
          {ALLERGEN_ORDER.map((allergen) => (
            <label
              key={allergen}
              className="em-checkrow"
              style={{ alignItems: withDescriptions ? "flex-start" : "center", gap: 8 }}
            >
              <input
                type="checkbox"
                checked={excludedAllergens.includes(allergen)}
                onChange={() => onToggleAllergen(allergen)}
                style={withDescriptions ? { marginTop: 3 } : undefined}
              />
              <span>
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                  {ALLERGEN_LABELS_NB[allergen]}
                </span>
                {withDescriptions ? (
                  <span
                    className="em-faint"
                    style={{ display: "block", fontSize: 11.5, marginTop: 1 }}
                  >
                    {ALLERGEN_DESCRIPTIONS_NB[allergen]}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <div className="em-eyebrow" style={{ marginBottom: 4 }}>
          Andre ingredienser jeg vil unngå
        </div>
        <IngredientPicker
          ingredients={ingredients}
          excludedIds={excludedIngredientIds}
          onAdd={onAddIngredient}
        />
        {excludedIngredientIds.length > 0 ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            {excludedIngredientIds.map((id) => (
              <span
                key={id}
                className="em-chip em-chip--neutral"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                {nameById.get(id) ?? id}
                <button
                  type="button"
                  onClick={() => onRemoveIngredient(id)}
                  aria-label={`Fjern ${nameById.get(id) ?? id}`}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    display: "inline-flex",
                    padding: 0,
                    color: "inherit",
                  }}
                >
                  <Icon name="close" size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="em-faint" style={{ fontSize: 12, marginTop: 8 }}>
            Søk og legg til ingredienser du vil filtrere bort, én og én.
          </p>
        )}
      </div>
    </div>
  );
}

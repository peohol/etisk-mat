"use client";

import { useMemo, useState } from "react";
import {
  ALLERGEN_DESCRIPTIONS_NB,
  ALLERGEN_LABELS_NB,
  ALLERGEN_ORDER,
} from "@etisk-mat/domain";
import type { Allergen } from "@etisk-mat/domain";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences } from "@/lib/preferences/types";
import type { IngredientSearchItem } from "@/lib/search-data";

/* Allergen-seksjonen på profilen (/konto). Lar brukeren huke av hvilke av de 14 allergenene som skal
   filtreres bort, og legge til egendefinerte ingredienser å unngå – via et ingrediens-søk med
   forhåndsvisning (samme datakilde som topbar-søket, men kun ingredienser). Lagres via
   `usePreferences` (Supabase for innloggede), og brukes av oppskriftslista og søket til å skjule
   matchende retter som standard. */

const MAX_SUGGESTIONS = 8;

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
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const excludedAllergens = prefs.ingredients.excludedAllergens ?? [];
  const excludedIngredientIds = prefs.ingredients.excludedIngredientIds ?? [];

  const nameById = useMemo(
    () => new Map(ingredients.map((item) => [item.id, item.name])),
    [ingredients],
  );

  const updateIngredients = (patch: Partial<PersistedPreferences["ingredients"]>) =>
    update({ ingredients: { ...prefs.ingredients, ...patch } });

  function toggleAllergen(allergen: Allergen) {
    const next = excludedAllergens.includes(allergen)
      ? excludedAllergens.filter((current) => current !== allergen)
      : [...excludedAllergens, allergen];
    updateIngredients({ excludedAllergens: next });
  }

  function addIngredient(id: string) {
    if (excludedIngredientIds.includes(id)) return;
    updateIngredients({ excludedIngredientIds: [...excludedIngredientIds, id] });
    setQuery("");
    setOpen(false);
  }

  function removeIngredient(id: string) {
    updateIngredients({
      excludedIngredientIds: excludedIngredientIds.filter((current) => current !== id),
    });
  }

  const q = query.trim().toLowerCase();
  const suggestions = useMemo(() => {
    if (!q) return [];
    const excluded = new Set(excludedIngredientIds);
    return ingredients
      .filter((item) => !excluded.has(item.id) && item.searchText.includes(q))
      .slice(0, MAX_SUGGESTIONS);
  }, [ingredients, q, excludedIngredientIds]);

  return (
    <section
      className="em-card em-card--pad"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      <div>
        <h2 className="em-display" style={{ fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}>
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

      <div className="emd-rail__group">
        <div className="em-eyebrow" style={{ marginBottom: 8 }}>
          De 14 allergenene
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
            gap: 8,
          }}
        >
          {ALLERGEN_ORDER.map((allergen) => (
            <label
              key={allergen}
              className="em-checkrow"
              style={{ alignItems: "flex-start", gap: 8 }}
            >
              <input
                type="checkbox"
                checked={excludedAllergens.includes(allergen)}
                onChange={() => toggleAllergen(allergen)}
                style={{ marginTop: 3 }}
              />
              <span>
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                  {ALLERGEN_LABELS_NB[allergen]}
                </span>
                <span className="em-faint" style={{ display: "block", fontSize: 11.5, marginTop: 1 }}>
                  {ALLERGEN_DESCRIPTIONS_NB[allergen]}
                </span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="emd-rail__group">
        <div className="em-eyebrow" style={{ marginBottom: 8 }}>
          Andre ingredienser jeg vil unngå
        </div>
        <div style={{ position: "relative" }}>
          <div className="em-search" style={{ height: 40 }}>
            <Icon name="search" size={16} />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              // Liten forsinkelse så et klikk i forslagslista rekker å registreres før den lukkes.
              onBlur={() => setTimeout(() => setOpen(false), 120)}
              placeholder="Søk etter ingrediens …"
              aria-label="Søk etter ingrediens å unngå"
            />
            {query ? (
              <button
                type="button"
                className="em-sheet__close"
                style={{ width: 22, height: 22 }}
                onMouseDown={(event) => {
                  event.preventDefault();
                  setQuery("");
                }}
                aria-label="Tøm søk"
              >
                <Icon name="close" size={12} />
              </button>
            ) : null}
          </div>
          {open && q.length > 0 && suggestions.length > 0 ? (
            <div
              className="em-card"
              style={{
                position: "absolute",
                top: "calc(100% + 6px)",
                left: 0,
                right: 0,
                zIndex: 20,
                padding: 8,
                boxShadow: "0 12px 30px rgba(0,0,0,0.12)",
              }}
            >
              <div className="em-eyebrow" style={{ padding: "4px 8px 6px" }}>
                Ingredienser
              </div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {suggestions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      // onMouseDown (ikke onClick) så valget skjer før input-blur lukker lista.
                      onMouseDown={(event) => {
                        event.preventDefault();
                        addIngredient(item.id);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        width: "100%",
                        textAlign: "left",
                        background: "none",
                        border: "none",
                        padding: 8,
                        borderRadius: 8,
                        cursor: "pointer",
                        color: "inherit",
                      }}
                    >
                      <span className="em-srcrow__icon">
                        <Icon name="ingredient" size={16} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontWeight: 600, fontSize: 14 }}>
                          {item.name}
                        </span>
                        <span className="em-faint" style={{ fontSize: 12 }}>
                          {item.sub}
                        </span>
                      </span>
                      <Icon name="plus" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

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
                  onClick={() => removeIngredient(id)}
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

      <CaveatBox icon="info">
        Allergenmerkingen utledes automatisk fra ingrediensenes navn og kategori, og kan være
        ufullstendig. Har du en alvorlig allergi, må du alltid sjekke den fullstendige oppskriften og
        produktmerkingen selv.
      </CaveatBox>
    </section>
  );
}

"use client";

import { useMemo, useState } from "react";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { IngredientPicker } from "@/components/IngredientPicker";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences, ServerPreferences } from "@/lib/preferences/types";
import {
  addIngredientSwap,
  ingredientSwaps,
  removeIngredientSwap,
} from "@/lib/preferences/substitution-rules";
import type { IngredientSearchItem } from "@/lib/search-data";

/* Konto-flate for brukerens GLOBALE bytteregler (ADR 0045/0146): «bytt alltid X → Y for meg».
   Brukeren søker på VANLIG navn (ingen rå id-er) og velger en ingrediens å bytte ut og en å bytte
   til. Reglene lagres i brukerpreferansene (Supabase for innloggede, lokalt ellers, via
   `usePreferences`) og anvendes i oppskrifts- og cook-visningen.

   Dette er brukerens EGNE valg – ikke kildebelagte påstander. Holdes bevisst adskilt fra de
   kildebelagte linjesubstitusjonene (ADR 0124, «↔ kan byttes med …»). Kategori-baserte regler (fra
   «hva kan jeg lage»-bryteren) styres et annet sted og er urørt her. */

export function SubstitutionPreferences({
  serverInitial,
  ingredients,
}: {
  serverInitial: ServerPreferences | null;
  ingredients: IngredientSearchItem[];
}) {
  const { prefs, update } = usePreferences(serverInitial);
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);

  const nameById = useMemo(
    () => new Map(ingredients.map((item) => [item.id, item.name])),
    [ingredients],
  );
  const displayName = (id: string) => nameById.get(id) ?? id;

  const rules = prefs.ingredients.substitutions;
  const swaps = ingredientSwaps(rules);

  const setSubstitutions = (next: PersistedPreferences["ingredients"]["substitutions"]) =>
    update({ ingredients: { ...prefs.ingredients, substitutions: next } });

  const addSwap = () => {
    if (!fromId || !toId) return;
    setSubstitutions(addIngredientSwap(rules, fromId, toId));
    setFromId(null);
    setToId(null);
  };

  const removeSwap = (from: string) => setSubstitutions(removeIngredientSwap(rules, from));

  // «Bytt ut»-søket skjuler ingredienser som allerede har en regel; «med»-søket skjuler den valgte kilden.
  const fromExcluded = swaps.map((swap) => swap.fromIngredientId);
  const toExcluded = fromId ? [fromId] : [];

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
          <Icon name="swap" size={18} />
          Mine faste bytter
        </h2>
        <p className="em-muted" style={{ fontSize: 13.5, marginTop: 4 }}>
          Bytt alltid en ingrediens med en annen for deg – f.eks. «bytt kumelk med havremelk».
          Byttene vises når du åpner en oppskrift og i matlagingsmodus. Dette er dine egne valg,
          ikke en faglig anbefaling.
        </p>
      </div>

      {swaps.length > 0 ? (
        <ul
          style={{
            listStyle: "none",
            padding: 0,
            margin: 0,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {swaps.map((swap) => (
            <li
              key={swap.fromIngredientId}
              className="em-chip em-chip--neutral"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                justifyContent: "space-between",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <strong>{displayName(swap.fromIngredientId)}</strong>
                <span aria-hidden style={{ opacity: 0.6 }}>
                  →
                </span>
                <strong>{displayName(swap.toIngredientId)}</strong>
              </span>
              <button
                type="button"
                onClick={() => removeSwap(swap.fromIngredientId)}
                aria-label={`Fjern bytte ${displayName(swap.fromIngredientId)} til ${displayName(swap.toIngredientId)}`}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 0,
                  color: "inherit",
                }}
              >
                <Icon name="close" size={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="em-faint" style={{ fontSize: 12.5 }}>
          Du har ingen faste bytter ennå. Legg til ett under.
        </p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <div className="em-eyebrow" style={{ marginBottom: 6 }}>
            Bytt alltid ut
          </div>
          {fromId ? (
            <span
              className="em-chip em-chip--neutral"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {displayName(fromId)}
              <button
                type="button"
                onClick={() => setFromId(null)}
                aria-label="Fjern valgt ingrediens"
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
          ) : (
            <IngredientPicker
              ingredients={ingredients}
              excludedIds={fromExcluded}
              onAdd={setFromId}
              placeholder="Søk etter ingrediens å bytte ut …"
            />
          )}
        </div>

        <div>
          <div className="em-eyebrow" style={{ marginBottom: 6 }}>
            Med
          </div>
          {toId ? (
            <span
              className="em-chip em-chip--neutral"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {displayName(toId)}
              <button
                type="button"
                onClick={() => setToId(null)}
                aria-label="Fjern valgt erstatning"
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
          ) : (
            <IngredientPicker
              ingredients={ingredients}
              excludedIds={toExcluded}
              onAdd={setToId}
              placeholder="Søk etter erstatning …"
            />
          )}
        </div>

        <div>
          <button
            type="button"
            className="em-btn em-btn--primary em-btn--sm"
            onClick={addSwap}
            disabled={!fromId || !toId}
          >
            Legg til bytte
          </button>
        </div>
      </div>

      <CaveatBox icon="info">
        Faste bytter er dine egne preferanser og endrer ikke oppskriftens helse-, miljø- eller
        etikkskår. Skårene regnes alltid ut fra de kildebelagte ingrediensene i oppskriften.
      </CaveatBox>
    </section>
  );
}

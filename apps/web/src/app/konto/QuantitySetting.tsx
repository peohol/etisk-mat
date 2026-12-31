"use client";

import type { QuantityMode } from "@etisk-mat/domain";
import type { ServerPreferences } from "@/lib/preferences/types";
import { usePreferences } from "@/lib/preferences/usePreferences";

const MODES: readonly { value: QuantityMode; label: string }[] = [
  { value: "practical", label: "Praktiske mengder" },
  { value: "exact", label: "Nøyaktige mengder" },
];

/** Hvordan mengdene vises når porsjonstallet endres. Følger kontoen, eller enheten når man ikke er innlogget. */
export function QuantitySetting({ serverInitial }: { serverInitial: ServerPreferences | null }) {
  const { prefs, update, ready } = usePreferences(serverInitial);
  return (
    <section className="em-card em-card--pad" aria-labelledby="mengder">
      <h2 id="mengder" className="em-display" style={{ fontSize: 16.5 }}>
        Mengder i oppskrifter
      </h2>
      <p className="em-muted" style={{ fontSize: 13, margin: "4px 0 12px" }}>
        Praktiske mengder er lette å måle opp når du endrer antall porsjoner. Nøyaktige mengder er
        regnet rett ut.
      </p>
      <div className="em-seg em-seg--full" role="group" aria-labelledby="mengder">
        {MODES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            disabled={!ready}
            // Ingen ser valgt ut før valget er lest, så feil knapp aldri blinker.
            aria-pressed={ready && prefs.recipeFilters.quantityMode === value}
            onClick={() =>
              update({ recipeFilters: { ...prefs.recipeFilters, quantityMode: value } })
            }
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

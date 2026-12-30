"use client";

import { useEffect, useState } from "react";
import { readTheme, saveTheme, THEMES, type ThemeChoice } from "@/lib/theme";

/** Valg mellom lys og mørk modus. Gjelder med en gang, og bare på denne enheten. */
export function ThemeSetting() {
  // Null til valget er lest på enheten, så feil knapp aldri ser valgt ut.
  const [choice, setChoice] = useState<ThemeChoice | null>(null);
  useEffect(() => setChoice(readTheme()), []);

  return (
    <section className="em-card em-card--pad" aria-labelledby="utseende">
      <h2 id="utseende" className="em-display" style={{ fontSize: 16.5 }}>
        Utseende
      </h2>
      <p className="em-muted" style={{ fontSize: 13, margin: "4px 0 12px" }}>
        Automatisk følger innstillingen på enheten. Valget gjelder bare her, ikke på andre enheter.
      </p>
      <div className="em-seg em-seg--full" role="group" aria-labelledby="utseende">
        {THEMES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={choice === value}
            onClick={() => {
              saveTheme(value);
              setChoice(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

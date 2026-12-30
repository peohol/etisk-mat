"use client";

import { useState } from "react";
import { Icon } from "@etisk-mat/ui";
import { Stepper } from "@/components/Stepper";
import { States } from "./States";
import styles from "./samples.module.css";

/* Prøveside for keramikken: appens egne knapper og filtre, klare til å trykkes på. */

const DIETS = ["Alt", "Vegetar", "Vegansk"] as const;
const FILTERS = ["Middag", "Suppe", "Salat", "Bakst", "Under 30 min", "Uten nøtter", "Rimelig"];

export function ButtonLab() {
  const [diet, setDiet] = useState<string>("Vegetar");
  const [chosen, setChosen] = useState<readonly string[]>(["Suppe", "Under 30 min"]);
  const [portions, setPortions] = useState(4);
  const [score, setScore] = useState(60);
  const toggle = (name: string) =>
    setChosen((now) =>
      now.includes(name) ? now.filter((other) => other !== name) : [...now, name],
    );
  return (
    <div className="emd-page">
      <h1 className="emd-h1">Knapper og filtre</h1>
      <p className="em-muted">Trykk, hold og dra. Bruk gjerne Tab-tasten også.</p>
      <div className={styles.lab}>
        <section className="em-card em-card--pad">
          <h2>Finn en oppskrift</h2>
          <div className="em-seg em-seg--full">
            {DIETS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={diet === name}
                onClick={() => setDiet(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className={styles.row}>
            {FILTERS.map((name) => (
              <button
                key={name}
                type="button"
                className="em-filterchip"
                aria-pressed={chosen.includes(name)}
                onClick={() => toggle(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <label className={styles.slide}>
            Minste miljøskår
            <input
              type="range"
              className="em-slider"
              value={score}
              onChange={(event) => setScore(Number(event.target.value))}
              style={
                {
                  "--em-slider-pct": `${score}%`,
                  "--em-slider-color": "var(--em-accent)",
                } as React.CSSProperties
              }
            />
          </label>
          <div className={styles.row}>
            <button type="button" className="em-btn em-btn--primary">
              Vis 24 oppskrifter
            </button>
            <button type="button" className="em-btn em-btn--ghost" onClick={() => setChosen([])}>
              Nullstill
            </button>
          </div>
        </section>
        <section className="em-card em-card--pad">
          <h2>Handleliste</h2>
          <p className="em-muted">
            Velg hvor mange du lager mat til, så regner vi ut hvor mye du trenger av hver vare.
          </p>
          <Stepper
            text={`${portions} porsjoner`}
            value={portions}
            min={1}
            max={12}
            labels={{ fewer: "Færre porsjoner", more: "Flere porsjoner" }}
            onChange={setPortions}
          />
          <button type="button" className="em-btn em-btn--primary em-btn--block">
            <Icon name="cart" size={18} mono />
            Legg i handlelista
          </button>
          <button type="button" className="em-btn em-btn--primary em-btn--block" disabled>
            Alt er lagt til
          </button>
        </section>
      </div>
      <section className={styles.onStone}>
        <h2 className="em-display">Rett på steinen</h2>
        <div className={styles.row}>
          <button type="button" className="em-btn em-btn--primary">
            Start matlagingen
          </button>
          <button type="button" className="em-btn em-btn--ghost">
            Se alle ingrediensene
          </button>
          <button type="button" className="em-filterchip" aria-pressed="false">
            Alle
          </button>
          <button type="button" className="em-filterchip" aria-pressed="true">
            Favoritter
          </button>
        </div>
      </section>
      <section className="em-card em-card--pad">
        <h2>Alle tilstandene</h2>
        <States />
      </section>
    </div>
  );
}

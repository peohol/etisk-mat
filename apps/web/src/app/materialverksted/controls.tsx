"use client";

import { useId } from "react";
import { formatNumber, type Range } from "./settings";
import styles from "./workshop.module.css";

/* Bryterne i verkstedet. De bygges av beskrivelsene i settings.ts, så en ny innstilling får bryter av seg selv. */

export function Slider({
  range: { label, min, max, step, unit, ends },
  value,
  original,
  onChange,
}: {
  range: Range;
  value: number;
  /** Verdien uten eget valg. */
  original: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const text = formatNumber(value, unit);
  // Avrunder bort halene fra desimalregningen, så to like verdier alltid er like.
  const nudge = (by: number) =>
    onChange(Math.min(max, Math.max(min, Math.round((value + by) * 1000) / 1000)));
  return (
    <div className={styles.slider}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{text}</output>
      <button
        type="button"
        className={styles.reset}
        aria-label={`Tilbakestill ${label.toLowerCase()}`}
        title="Tilbakestill"
        disabled={value === original}
        onClick={() => onChange(original)}
      >
        ↺
      </button>
      <div className={styles.track}>
        <button type="button" aria-label={`${label}: mindre`} onClick={() => nudge(-step)}>
          −
        </button>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={text}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <button type="button" aria-label={`${label}: mer`} onClick={() => nudge(step)}>
          +
        </button>
      </div>
      {ends ? (
        <p className={styles.ends}>
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </p>
      ) : null}
    </div>
  );
}

export function Options<Id extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Id;
  options: Record<Id, string>;
  onChange: (id: Id) => void;
}) {
  return (
    <fieldset className={styles.options}>
      <legend>{label}</legend>
      <div>
        {(Object.entries(options) as [Id, string][]).map(([id, text]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Nedtrekksliste i linja øverst. */
export function Pick<Id extends string>({
  label,
  value,
  options,
  className = "",
  onChange,
}: {
  label: string;
  value: Id;
  options: Record<Id, { label: string }>;
  className?: string;
  onChange: (id: Id) => void;
}) {
  return (
    <label className={`${styles.field} ${className}`}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as Id)}>
        {(Object.entries(options) as [Id, { label: string }][]).map(([id, option]) => (
          <option key={id} value={id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

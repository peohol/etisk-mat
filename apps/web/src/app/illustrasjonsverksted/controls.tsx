"use client";

import { useId, type ReactNode } from "react";
import { PALETTES, type PaletteId } from "./colors";
import { formatValue, SETTINGS, type Range, type SpotKey, type SpotValue } from "./settings";
import styles from "./workshop.module.css";

/* Bryterne i panelet. De bygges av beskrivelsen i settings.ts, så en ny innstilling får bryter av seg selv. */

const SWATCH = ["rodbete", "molte", "kantarell", "ert", "fjord"] as const;

export function Setting({
  id,
  value,
  original,
  hint,
  onChange,
}: {
  id: SpotKey;
  value: SpotValue;
  /** Verdien uten eget valg. */
  original: SpotValue;
  hint?: ReactNode;
  onChange: (value: SpotValue) => void;
}) {
  const setting = SETTINGS[id];
  const reset = (
    <button
      type="button"
      className={styles.reset}
      aria-label={`Tilbakestill ${setting.label.toLowerCase()}`}
      title="Tilbakestill"
      disabled={value === original}
      onClick={() => onChange(original)}
    >
      ↺
    </button>
  );
  if (setting.kind === "range") {
    return (
      <Slider id={id} setting={setting} value={Number(value)} reset={reset} onChange={onChange} />
    );
  }
  return (
    <fieldset className={styles.options}>
      <legend>
        {setting.label}
        {reset}
      </legend>
      {hint ? <p>{hint}</p> : null}
      <div>
        {Object.entries(setting.options).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            onClick={() => onChange(key as SpotValue)}
          >
            {id === "palette" && key in PALETTES ? (
              <span className={styles.swatch} aria-hidden="true">
                {SWATCH.map((tone) => (
                  <span key={tone} style={{ background: PALETTES[key as PaletteId].tones[tone] }} />
                ))}
              </span>
            ) : null}
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Slider({
  id,
  setting: { label, min, max, step },
  value,
  reset,
  onChange,
}: {
  id: SpotKey;
  setting: Range;
  value: number;
  reset: ReactNode;
  onChange: (value: SpotValue) => void;
}) {
  const inputId = useId();
  const text = formatValue(id, value);
  const nudge = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));
  return (
    <div className={styles.slider}>
      <label htmlFor={inputId}>{label}</label>
      <output htmlFor={inputId}>{text}</output>
      {reset}
      <div className={styles.track}>
        <button type="button" aria-label={`${label}: mindre`} onClick={() => nudge(-step)}>
          −
        </button>
        <input
          id={inputId}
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
    </div>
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
  options: readonly { id: Id; label: string }[];
  className?: string;
  onChange: (id: Id) => void;
}) {
  return (
    <label className={`${styles.field} ${className}`}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => {
          const next = options.find(({ id }) => id === event.target.value);
          if (next) onChange(next.id);
        }}
      >
        {options.map(({ id, label: text }) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
export const optionsOf = <Id extends string>(source: Record<Id, string | { label: string }>) =>
  (Object.entries(source) as [Id, string | { label: string }][]).map(([id, option]) => ({
    id,
    label: typeof option === "string" ? option : option.label,
  }));

"use client";

import { useId, useState, type ReactNode } from "react";
import {
  isChanged,
  matchingPreset,
  PRESET_IDS,
  presetName,
  presetSetup,
  PRESETS,
  setupName,
  type Setup,
} from "./presets";
import { Library } from "./Library";
import {
  formatValue,
  GROUPS,
  isSameConfig,
  PARTS,
  relevantSettings,
  setting,
  SHARED_GROUPS,
  SURFACE_IDS,
  valueOf,
  withGroupFrom,
  withSetting,
  type GroupId,
  type Part,
  type RangeSetting,
  type SettingId,
  type Value,
} from "./settings";
import type { Favorites } from "./store";
import { PALETTES, type Palette } from "./viz/colors";
import styles from "./workshop.module.css";

const TABS = {
  mix: "Kombiner",
  adjust: "Juster",
  keep: "Lagre og del",
} as const;
type Tab = keyof typeof TABS;

/** Hva panelet kan gjøre med oppsettet som er valgt. */
interface Editing {
  setup: Setup;
  onChange: (setup: Setup) => void;
  /** Viser hvor på siden en gruppe virker. */
  onHighlight: (group: GroupId) => void;
  /** Går til en side der gruppa synes. `null` når den alt er synlig. */
  goToGroup: (group: GroupId) => (() => void) | null;
}

export function ControlPanel({
  favorites,
  choices,
  onCompare,
  onClose,
  ...editing
}: Editing & {
  favorites: Favorites;
  choices: ReactNode;
  onCompare: (setup: Setup) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("mix");
  const { setup, onChange } = editing;
  const changed = isChanged(setup);

  return (
    <aside className={styles.panel} aria-label="Endre skårvisningen">
      <div className={styles.panelHead}>
        <h2>{setupName(setup)}</h2>
        <button type="button" className={styles.quiet} onClick={onClose}>
          Lukk
        </button>
      </div>
      <div className={styles.panelChoices}>{choices}</div>
      <p className={styles.idea}>
        {changed
          ? `Bygger på ${presetName(setup.base)}, med endringer. `
          : PRESETS[setup.base].idea}
        {changed ? (
          <button
            type="button"
            className={styles.inlineButton}
            onClick={() => onChange(presetSetup(setup.base))}
          >
            Tilbake til {presetName(setup.base)}
          </button>
        ) : null}
      </p>
      <div className={styles.tabs} role="group" aria-label="Hva vil du gjøre?">
        {(Object.keys(TABS) as Tab[]).map((id) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {TABS[id]}
          </button>
        ))}
      </div>
      {tab === "mix" ? <Mix {...editing} /> : null}
      {tab === "adjust" ? <Adjust {...editing} /> : null}
      {tab === "keep" ? (
        <Library setup={setup} favorites={favorites} onChange={onChange} onCompare={onCompare} />
      ) : null}
    </aside>
  );
}

/** Velger retning for hver del av appen. */
function Mix({ setup, onChange, onHighlight }: Editing) {
  const row = (group: GroupId) => {
    const current = matchingPreset(setup.config, group, setup.base);
    return (
      <div key={group} className={styles.mixRow} role="group" aria-label={GROUPS[group].label}>
        <span title={GROUPS[group].where}>
          {GROUPS[group].label}
          {current ? null : <small> justert</small>}
        </span>
        <div>
          {PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={current === id}
              aria-label={`${GROUPS[group].label} fra ${presetName(id)}`}
              title={presetName(id)}
              onClick={() => {
                onChange({
                  ...setup,
                  config: withGroupFrom(setup.config, group, PRESETS[id].config),
                });
                onHighlight(group);
              }}
            >
              {PRESETS[id].mark}
            </button>
          ))}
        </div>
      </div>
    );
  };
  return (
    <>
      <p className={styles.hint}>
        Velg retning for hver flate. 0 er dagens design, ★ er den jeg anbefaler.
      </p>
      <section className={styles.block}>
        <h3>Flater</h3>
        {SURFACE_IDS.map(row)}
      </section>
      <section className={styles.block}>
        <h3>Felles for alt</h3>
        {SHARED_GROUPS.map(row)}
      </section>
    </>
  );
}

/** Finjusterer én gruppe om gangen. */
function Adjust(editing: Editing) {
  const [open, setOpen] = useState<GroupId | null>(null);
  const { setup, onHighlight } = editing;
  const section = (group: GroupId) => {
    const source = matchingPreset(setup.config, group, setup.base);
    return (
      <section key={group} className={styles.group}>
        <h4>
          <button
            type="button"
            aria-expanded={open === group}
            onClick={() => {
              setOpen(open === group ? null : group);
              if (open !== group) onHighlight(group);
            }}
          >
            <span>{GROUPS[group].label}</span>
            <span className={styles.source}>{source ? presetName(source) : "Justert"}</span>
          </button>
        </h4>
        {open === group ? <GroupControls group={group} {...editing} /> : null}
      </section>
    );
  };
  return (
    <>
      <h3 className={styles.heading}>Hver flate</h3>
      {SURFACE_IDS.map(section)}
      <h3 className={styles.heading}>Overalt</h3>
      {SHARED_GROUPS.map(section)}
    </>
  );
}

function GroupControls({
  group,
  setup,
  onChange,
  goToGroup,
}: Editing & {
  group: GroupId;
}) {
  const original = PRESETS[setup.base].config;
  const goTo = goToGroup(group);
  const control = (id: SettingId) => (
    <SettingControl
      key={id}
      id={id}
      value={valueOf(setup.config, id)}
      original={valueOf(original, id)}
      onChange={(value) => onChange({ ...setup, config: withSetting(setup.config, id, value) })}
    />
  );
  const ids = relevantSettings(setup.config, group);
  const extra = ids.filter((id) => setting(id).advanced);
  const main = ids.filter((id) => !setting(id).advanced);
  const parts = [...new Set(main.map((id) => setting(id).part))];
  return (
    <div className={styles.controls}>
      <p className={styles.hint}>
        {GROUPS[group].where}{" "}
        {goTo ? (
          <button type="button" className={styles.inlineButton} onClick={goTo}>
            Vis en side med dette
          </button>
        ) : null}
      </p>
      {parts.map((part) => (
        <PartControls key={part ?? "felles"} part={part}>
          {main.filter((id) => setting(id).part === part).map(control)}
        </PartControls>
      ))}
      {extra.length > 0 ? (
        <details className={styles.advanced}>
          <summary>Flere valg</summary>
          <div className={styles.controls}>{extra.map(control)}</div>
        </details>
      ) : null}
      {isSameConfig(setup.config, original, [group]) ? null : (
        <button
          type="button"
          className={styles.quiet}
          onClick={() =>
            onChange({ ...setup, config: withGroupFrom(setup.config, group, original) })
          }
        >
          Tilbakestill {GROUPS[group].label.toLowerCase()} til {presetName(setup.base)}
        </button>
      )}
    </div>
  );
}

/** Formen står åpen. Tall, tekst og farge åpnes når man trenger dem, så panelet er kort. */
function PartControls({ part, children }: { part: Part | undefined; children: ReactNode }) {
  if (!part) return children;
  return (
    <details className={styles.part} open={part === "form"}>
      <summary>{PARTS[part]}</summary>
      <div className={styles.controls}>{children}</div>
    </details>
  );
}

function SettingControl({
  id,
  value,
  original,
  onChange,
}: {
  id: SettingId;
  value: Value;
  original: Value;
  onChange: (value: Value) => void;
}) {
  const definition = setting(id);
  const reset = (
    <button
      type="button"
      className={styles.reset}
      aria-label={`Tilbakestill ${definition.label.toLowerCase()}`}
      title="Tilbakestill"
      disabled={value === original}
      onClick={() => onChange(original)}
    >
      ↺
    </button>
  );
  if (definition.kind === "range") {
    return (
      <Slider
        id={id}
        definition={definition}
        value={Number(value)}
        reset={reset}
        onChange={onChange}
      />
    );
  }
  return (
    <fieldset className={styles.options}>
      <legend>
        {definition.label}
        {reset}
      </legend>
      <div>
        {Object.entries(definition.options).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            onClick={() => onChange(key)}
          >
            {key in PALETTES && definition.key === "palette" ? (
              <span
                className={styles.swatch}
                style={{
                  background: `linear-gradient(to right, ${PALETTES[key as Palette].stops.join(", ")})`,
                }}
              />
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
  definition: { label, min, max, step },
  value,
  reset,
  onChange,
}: {
  id: SettingId;
  definition: RangeSetting;
  value: number;
  reset: ReactNode;
  onChange: (value: Value) => void;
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

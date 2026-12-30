"use client";

import { Options, Slider } from "./controls";
import type { ParamKey } from "./engine/params";
import { Library } from "./Library";
import { FAMILIES, FAMILY_IDS, materialOf, materialsIn, type FamilyId } from "./materials";
import {
  changed,
  isChanged,
  isToday,
  presetSetup,
  PRESETS,
  RECOMMENDED,
  setupName,
  type Setup,
} from "./presets";
import {
  baseParams,
  chosenIn,
  formatNumber,
  LIGHT_RANGES,
  LINES,
  PARAMS,
  paramsOf,
  rangeFor,
  withMaterial,
  withParam,
  type Config,
} from "./settings";
import type { Reading, Skin } from "./skin";
import type { SavedSetups } from "./store";
import styles from "./workshop.module.css";

export const TABS = {
  stone: "Stein",
  paper: "Papir",
  clay: "Keramikk",
  film: "Korn",
  light: "Lys",
  keep: "Lagre",
} as const;
export type Tab = keyof typeof TABS;

type Change = (change: (config: Config) => Config) => void;

export function Panel({
  setup,
  tab,
  dark,
  skin,
  saved,
  onTab,
  onChange,
  onCompare,
  onResetAll,
  onClose,
}: {
  setup: Setup;
  tab: Tab;
  dark: boolean;
  skin: Skin | null;
  saved: SavedSetups;
  onTab: (tab: Tab) => void;
  onChange: (setup: Setup) => void;
  onCompare: (setup: Setup) => void;
  onResetAll: () => void;
  onClose: () => void;
}) {
  const today = isToday(setup);
  const change: Change = (next) => onChange(changed(setup, next));
  return (
    <aside className={styles.panel} aria-label="Juster materialene">
      <div className={styles.panelHead}>
        <h2>{setupName(setup)}</h2>
        <button type="button" className={styles.quiet} onClick={onClose}>
          Lukk
        </button>
      </div>
      <p className={styles.idea}>
        {isChanged(setup) ? (
          <>
            Bygger på {PRESETS[setup.base].label}, med endringer.{" "}
            <button
              type="button"
              className={styles.inlineButton}
              onClick={() => onChange(presetSetup(setup.base))}
            >
              Tilbakestill
            </button>
          </>
        ) : (
          PRESETS[setup.base].idea
        )}
      </p>
      <div className={styles.tabs} role="group" aria-label="Hva vil du justere?">
        {(Object.keys(TABS) as Tab[]).map((id) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => onTab(id)}>
            {TABS[id]}
          </button>
        ))}
      </div>
      {tab === "keep" ? (
        <Library
          setup={setup}
          saved={saved}
          onChange={onChange}
          onCompare={onCompare}
          onResetAll={onResetAll}
        />
      ) : today ? (
        <div className={styles.controls}>
          <p>Dette er appen uten materialer, så det er ingenting å justere.</p>
          <button
            type="button"
            className={styles.primary}
            onClick={() => onChange(presetSetup(RECOMMENDED))}
          >
            Begynn med {PRESETS[RECOMMENDED].label}
          </button>
        </div>
      ) : (
        <>
          {tab === "light" ? (
            <LightControls config={setup.config} change={change} />
          ) : (
            <FamilyControls
              key={tab}
              family={tab}
              config={setup.config}
              dark={dark}
              change={change}
            />
          )}
          <Compare setup={setup} onCompare={onCompare} />
          {skin ? <Readings readings={skin.readings} /> : null}
        </>
      )}
    </aside>
  );
}

function FamilyControls({
  family,
  config,
  dark,
  change,
}: {
  family: FamilyId;
  config: Config;
  dark: boolean;
  change: Change;
}) {
  const { label, place, toneLabel } = FAMILIES[family];
  const own = config[family];
  const id = chosenIn(config, family, dark);
  const material = materialOf(id);
  const params = paramsOf(config, id);
  const base = baseParams(id);
  const control = (key: ParamKey) => (
    <Slider
      key={key}
      range={rangeFor(id, key)}
      value={params[key]}
      original={base[key]}
      onChange={(value) => change((now) => withParam(now, id, key, value))}
    />
  );
  const tuned = Object.keys(config.tuning[id] ?? {}).length > 0;
  return (
    <div className={styles.controls}>
      <label className={styles.switch}>
        <input
          type="checkbox"
          checked={own.on}
          onChange={(event) => {
            const { checked } = event.target;
            change((now) => ({ ...now, [family]: { ...now[family], on: checked } }));
          }}
        />
        <span>
          Tekstur på {place.toLowerCase()}
          {own.on ? "" : " er av. Fargen er den samme."}
        </span>
      </label>
      <Options
        label={family === "stone" ? `${label} i ${dark ? "mørk" : "lys"} modus` : label}
        value={id}
        options={
          Object.fromEntries(
            materialsIn(family).map(([key, { label: text }]) => [key, text]),
          ) as Record<typeof id, string>
        }
        onChange={(next) => change((now) => withMaterial(now, family, next, dark))}
      />
      <p className={styles.hint}>{material.idea}</p>
      {material.main.map(control)}
      {toneLabel && "tone" in own ? (
        <Slider
          range={{
            ...PARAMS.strength,
            label: toneLabel,
            max: 1,
            ends: ["Appens farge i dag", "Materialets farge"],
          }}
          value={own.tone}
          original={1}
          onChange={(tone) => change((now) => ({ ...now, [family]: { ...now[family], tone } }))}
        />
      ) : null}
      <details className={styles.more}>
        <summary>Finjuster</summary>
        <div className={styles.controls}>
          {material.fine.filter((key) => key !== "seed").map(control)}
          <div className={styles.seed}>
            <span>
              Mønster <output>{formatNumber(params.seed, "number")}</output>
            </span>
            <button
              type="button"
              onClick={() =>
                change((now) =>
                  withParam(now, id, "seed", 1 + Math.floor(Math.random() * PARAMS.seed.max)),
                )
              }
            >
              Nytt mønster
            </button>
          </div>
        </div>
      </details>
      {tuned ? (
        <button
          type="button"
          className={styles.quiet}
          onClick={() =>
            change((now) => {
              const tuning = { ...now.tuning };
              delete tuning[id];
              return { ...now, tuning };
            })
          }
        >
          Tilbakestill {material.label.toLowerCase()}
        </button>
      ) : null}
    </div>
  );
}

function LightControls({ config: { light }, change }: { config: Config; change: Change }) {
  const set = (values: Partial<Config["light"]>) =>
    change((now) => ({ ...now, light: { ...now.light, ...values } }));
  return (
    <div className={styles.controls}>
      <p className={styles.hint}>
        Alt på siden får lys fra samme sted: kornene i steinen, fibrene i papiret, refleksen på
        knappene og skyggen under arkene.
      </p>
      <Slider
        range={LIGHT_RANGES.angle}
        value={light.angle}
        original={-45}
        onChange={(angle) => set({ angle })}
      />
      <Slider
        range={LIGHT_RANGES.shadow}
        value={light.shadow}
        original={1}
        onChange={(shadow) => set({ shadow })}
      />
      <Options
        label="Linjer"
        value={light.lines}
        options={LINES}
        onChange={(lines) => set({ lines })}
      />
    </div>
  );
}

/** Snarveier til de to sammenligningene som sier mest. */
function Compare({ setup, onCompare }: { setup: Setup; onCompare: (setup: Setup) => void }) {
  const smooth = (): Setup => ({
    ...setup,
    name: `${setupName(setup)}, glatt`.slice(0, 60),
    config: FAMILY_IDS.reduce<Config>(
      (config, family) => ({ ...config, [family]: { ...config[family], on: false } }),
      setup.config,
    ),
  });
  return (
    <section className={styles.block}>
      <h3>Sammenlign</h3>
      <div className={styles.buttonRow}>
        <button type="button" onClick={() => onCompare(smooth())}>
          Samme uten tekstur
        </button>
        <button type="button" onClick={() => onCompare(presetSetup("today"))}>
          Appen i dag
        </button>
      </div>
    </section>
  );
}

function Readings({ readings }: { readings: readonly Reading[] }) {
  return (
    <section className={styles.block}>
      <h3>Lesbarhet, målt på det verste stedet i teksturen</h3>
      <ul className={styles.readings}>
        {readings.map(({ label, ratio, needs }) => (
          <li key={label} data-ok={ratio >= needs}>
            <span>{label}</span>
            <span>
              {ratio.toFixed(1).replace(".", ",")} {ratio >= needs ? "God nok" : "For svak"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

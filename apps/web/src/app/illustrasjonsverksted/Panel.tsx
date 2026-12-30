"use client";

import { useState, type ReactNode } from "react";
import { Setting } from "./controls";
import { FAMILIES, familyWith, MAIN_MOTIFS, MOTIFS, SEASONS } from "./drawings";
import { Illustration } from "./Illustration";
import { Library } from "./Library";
import { canMove, prefersStill } from "./motion";
import { isChanged, presetName, presetSetup, PRESETS, setupName, type Setup } from "./presets";
import {
  BASE_LOOK,
  familyLook,
  inherited,
  layoutKeysFor,
  LOOK_KEYS,
  resolveSpot,
  withAll,
  withoutSpot,
  withSpot,
  type Look,
  type Spot,
  type SpotKey,
} from "./settings";
import { isSeasonal, SITUATIONS, type SituationId } from "./situations";
import type { SavedSetups } from "./store";
import styles from "./workshop.module.css";

const TABS = { spot: "Dette stedet", all: "Alle steder", keep: "Lagre og del" } as const;
type Tab = keyof typeof TABS;

/** Hovedvalgene står åpne. Resten åpnes når man trenger det. */
const FINE_LAYOUT: ReadonlySet<SpotKey> = new Set(["x", "y", "gapTitle", "gapText"]);
const STYLE: readonly (keyof Look)[] = ["palette", "range", "saturation", "weight", "detail"];

export function Panel({
  setup,
  situation,
  saved,
  onChange,
  onCompare,
  onReplay,
  onResetAll,
  onClose,
}: {
  setup: Setup;
  /** Stedet man ser på, eller `null` i galleriet, der bare utseendet kan endres. */
  situation: SituationId | null;
  saved: SavedSetups;
  onChange: (setup: Setup) => void;
  onCompare: (setup: Setup) => void;
  onReplay: () => void;
  onResetAll: () => void;
  onClose: () => void;
}) {
  const [chosen, setTab] = useState<Tab>("spot");
  const tab = chosen === "spot" && !situation ? "all" : chosen;
  const setConfig = (config: Setup["config"]) => onChange({ ...setup, config });
  return (
    <aside className={styles.panel} aria-label="Endre illustrasjonene">
      <div className={styles.panelHead}>
        <h2>{setupName(setup)}</h2>
        <button type="button" className={styles.quiet} onClick={onClose}>
          Lukk
        </button>
      </div>
      <p className={styles.idea}>
        {isChanged(setup) ? (
          <>
            Bygger på {presetName(setup.base)}, med endringer.{" "}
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
      <div className={styles.tabs} role="group" aria-label="Hva vil du endre?">
        {(Object.keys(TABS) as Tab[])
          .filter((id) => id !== "spot" || situation)
          .map((id) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {TABS[id]}
            </button>
          ))}
      </div>
      {tab === "spot" && situation ? (
        <SpotControls id={situation} setup={setup} setConfig={setConfig} onReplay={onReplay} />
      ) : null}
      {tab === "all" ? (
        <AllControls setup={setup} setConfig={setConfig} onReplay={onReplay} />
      ) : null}
      {tab === "keep" ? (
        <Library
          setup={setup}
          saved={saved}
          onChange={onChange}
          onCompare={onCompare}
          onResetAll={onResetAll}
        />
      ) : null}
    </aside>
  );
}

type SetConfig = (config: Setup["config"]) => void;

function Motion({ on, onReplay }: { on: boolean; onReplay: () => void }) {
  const still = prefersStill();
  return (
    <>
      <button type="button" disabled={!on || still} onClick={onReplay}>
        Spill av igjen
      </button>
      {still ? (
        <p className={styles.hint}>
          Enheten din er stilt inn på mindre bevegelse, så tegningene står stille.
        </p>
      ) : null}
    </>
  );
}

function SpotControls({
  id,
  setup: { config },
  setConfig,
  onReplay,
}: {
  id: SituationId;
  setup: Setup;
  setConfig: SetConfig;
  onReplay: () => void;
}) {
  const spot = resolveSpot(config, id);
  const base = inherited(config, id);
  const set = (values: Partial<Spot>) => setConfig(withSpot(config, id, values));
  const control = (key: SpotKey) => (
    <Setting
      key={key}
      id={key}
      value={spot[key]}
      original={base[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );
  const layout = layoutKeysFor(id, spot).filter((key) => key !== "motif");
  const own = config.spots[id];
  const { verdict, label } = SITUATIONS[id];
  const seasonal = isSeasonal(id);
  return (
    <div className={styles.controls}>
      <p className={styles.verdict}>
        <strong>{verdict.use ? "Jeg ville brukt den her." : "Jeg ville latt være her."}</strong>{" "}
        {verdict.text}
      </p>
      {control("show")}
      {spot.show === "drawing" ? (
        <>
          {control("family")}
          {seasonal && !FAMILIES[spot.family].seasons ? (
            <p className={styles.hint}>
              Årstidene er bare tegnet i A og D, så her vises den fra D.
            </p>
          ) : null}
          <fieldset className={styles.motifs}>
            <legend>Illustrasjon</legend>
            <div>
              {(seasonal ? SEASONS : MAIN_MOTIFS).map((motif) => (
                <button
                  key={motif}
                  type="button"
                  aria-pressed={spot.motif === motif}
                  aria-label={MOTIFS[motif].label}
                  title={MOTIFS[motif].label}
                  onClick={() => set({ motif })}
                >
                  <Illustration motif={motif} style={spot} />
                </button>
              ))}
            </div>
          </fieldset>
          {layout.filter((key) => !FINE_LAYOUT.has(key)).map(control)}
          {canMove(spot.motif) ? (
            <div className={styles.motion}>
              {control("motion")}
              <Motion on={spot.motion === "on"} onReplay={onReplay} />
            </div>
          ) : null}
          <details className={styles.more}>
            <summary>Finjuster plasseringen</summary>
            <div className={styles.controls}>
              {layout.filter((key) => FINE_LAYOUT.has(key)).map(control)}
            </div>
          </details>
          <details className={styles.more}>
            <summary>Egne farger og strek her</summary>
            <div className={styles.controls}>
              {STYLE.map((key) => styleControl(key, spot, control))}
            </div>
          </details>
        </>
      ) : null}
      {own ? (
        <button
          type="button"
          className={styles.quiet}
          onClick={() => setConfig(withoutSpot(config, id))}
        >
          Tilbakestill «{label}»
        </button>
      ) : null}
    </div>
  );
}

const styleControl = (
  key: SpotKey,
  { family, motif }: Pick<Spot, "family"> & Partial<Pick<Spot, "motif">>,
  control: (key: SpotKey) => ReactNode,
) =>
  key === "weight" && !FAMILIES[motif ? familyWith(family, motif) : family].thin ? (
    <div key={key}>
      {control(key)}
      <p className={styles.hint}>
        Den botaniske streken er alt så tynn at den ikke kan bli tynnere.
      </p>
    </div>
  ) : (
    control(key)
  );

function AllControls({
  setup: { config },
  setConfig,
  onReplay,
}: {
  setup: Setup;
  setConfig: SetConfig;
  onReplay: () => void;
}) {
  const look = familyLook(config);
  const control = (key: SpotKey) => (
    <Setting
      key={key}
      id={key}
      value={look[key as keyof Look]}
      original={BASE_LOOK[key as keyof Look]}
      onChange={(value) => setConfig(withAll(config, { [key]: value }))}
    />
  );
  const exceptions = Object.entries(config.spots).filter(([, spot]) =>
    LOOK_KEYS.some((key) => key in spot),
  );
  return (
    <div className={styles.controls}>
      {control("show")}
      {control("family")}
      <p className={styles.hint}>{FAMILIES[look.family].idea}</p>
      {control("scale")}
      {STYLE.map((key) => styleControl(key, look, control))}
      <div className={styles.motion}>
        {control("motion")}
        <Motion on={look.motion === "on"} onReplay={onReplay} />
      </div>
      {exceptions.length > 0 ? (
        <p className={styles.hint}>
          Disse stedene har egne valg, og følger ikke alt over:{" "}
          {exceptions.map(([id]) => SITUATIONS[id as SituationId].label).join(", ")}.{" "}
          <button
            type="button"
            className={styles.inlineButton}
            onClick={() =>
              setConfig(
                exceptions.reduce(
                  (next, [id]) => withoutSpot(next, id as SituationId, LOOK_KEYS),
                  config,
                ),
              )
            }
          >
            La alle følge
          </button>
        </p>
      ) : null}
    </div>
  );
}

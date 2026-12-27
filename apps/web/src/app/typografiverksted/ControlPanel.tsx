"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  GROUP_IDS,
  GROUPS,
  isSameConfig,
  isSameStyle,
  presetName,
  PRESETS,
  setupName,
  withFont,
  type GroupId,
  type GroupStyle,
  type Setup,
} from "./config";
import { BACKGROUNDS, contrast, TEXT_COLORS } from "./color";
import { FONT_IDS, FONTS, fontStack, type FontId } from "./fonts";
import {
  decodeSetup,
  describeSetup,
  formatLeading,
  formatSize,
  formatTracking,
  shareUrl,
  type Favorite,
} from "./share";
import styles from "./workshop.module.css";

export function ControlPanel({
  setup,
  favorites,
  choices,
  onChange,
  onHighlight,
  onSave,
  onRemove,
  onClose,
}: {
  setup: Setup;
  favorites: readonly Favorite[];
  choices: ReactNode;
  onChange: (setup: Setup) => void;
  onHighlight: (group: GroupId) => void;
  /** Gir `false` når nettleseren ikke lar oss lagre. */
  onSave: (name: string) => boolean;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const [openGroup, setOpenGroup] = useState<GroupId | null>(null);
  const { config, base } = setup;
  const preset = PRESETS[base];
  const changed = !isSameConfig(config, preset.config);

  const changeGroup = (id: GroupId, style: GroupStyle) =>
    onChange({ ...setup, config: { ...config, groups: { ...config.groups, [id]: style } } });

  return (
    <aside className={styles.panel} aria-label="Juster typografien">
      <div className={styles.panelHead}>
        <h2>{setupName(setup)}</h2>
        <button type="button" className={styles.quiet} onClick={onClose}>
          Lukk
        </button>
      </div>
      <div className={styles.panelChoices}>{choices}</div>
      <p className={styles.idea}>
        {changed ? `Bygger på ${presetName(base)}, med dine endringer.` : preset.idea}{" "}
        {changed ? (
          <button
            type="button"
            className={styles.inlineButton}
            onClick={() => onChange({ base, name: null, config: preset.config })}
          >
            Tilbakestill alt
          </button>
        ) : null}
      </p>

      {GROUP_IDS.map((id) => {
        const open = openGroup === id;
        const style = config.groups[id];
        const original = preset.config.groups[id];
        return (
          <section key={id} className={styles.group}>
            <h3>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => {
                  setOpenGroup(open ? null : id);
                  if (!open) onHighlight(id);
                }}
              >
                <span>{GROUPS[id].label}</span>
                <span className={styles.groupFont} style={{ fontFamily: fontStack(style.font) }}>
                  {FONTS[style.font].label}
                  {isSameStyle(style, original) ? "" : " · endret"}
                </span>
              </button>
            </h3>
            {open ? (
              <GroupControls
                id={id}
                style={style}
                original={original}
                onChange={(next) => changeGroup(id, next)}
              >
                {id === "meta" ? (
                  <>
                    <FontPicker
                      label="Skrift for mengder og tekniske tall"
                      value={config.tech.font}
                      onChange={(font) =>
                        onChange({
                          ...setup,
                          config: { ...config, tech: { ...config.tech, font } },
                        })
                      }
                    />
                    <Slider
                      label="Størrelse på mengder og tekniske tall"
                      value={Math.round(config.tech.size * 100)}
                      original={Math.round(preset.config.tech.size * 100)}
                      min={70}
                      max={140}
                      step={1}
                      format={(value) => `${value} %`}
                      onChange={(value) =>
                        onChange({
                          ...setup,
                          config: { ...config, tech: { ...config.tech, size: value / 100 } },
                        })
                      }
                    />
                  </>
                ) : id === "body" ? (
                  <Options
                    label="Stegene i matlagingsmodus"
                    value={config.cookingStep}
                    options={[
                      { value: "body", label: "Som brødtekst" },
                      { value: "heading", label: "Som overskrift" },
                    ]}
                    onChange={(cookingStep) =>
                      onChange({ ...setup, config: { ...config, cookingStep } })
                    }
                  />
                ) : null}
              </GroupControls>
            ) : null}
          </section>
        );
      })}

      <Keep setup={setup} favorites={favorites} onSave={onSave} onRemove={onRemove} />
      <Share setup={setup} onChange={onChange} />
    </aside>
  );
}

function GroupControls({
  id,
  style,
  original,
  onChange,
  children,
}: {
  id: GroupId;
  style: GroupStyle;
  original: GroupStyle;
  onChange: (style: GroupStyle) => void;
  /** Flere avanserte valg for denne gruppa. */
  children?: ReactNode;
}) {
  const { sample } = GROUPS[id];
  const font = FONTS[style.font];
  const set = (change: Partial<GroupStyle>) => onChange({ ...style, ...change });
  const [minWeight, maxWeight] = font.weights;
  const uniform = id === "display" || id === "heading" || id === "ui";
  // I dag er tyngden ulik fra sted til sted. Glideren starter på den vanligste.
  const strongToday = 600;

  return (
    <div className={styles.controls}>
      <p className={styles.where}>{GROUPS[id].where}</p>
      <FontPicker
        label="Skrift"
        value={style.font}
        onChange={(next) => onChange(withFont(style, next))}
      />
      <Slider
        label="Størrelse"
        value={Math.round(style.size * 100)}
        original={Math.round(original.size * 100)}
        min={70}
        max={150}
        step={1}
        format={(value) => formatSize(id, value / 100)}
        onChange={(value) => set({ size: value / 100 })}
      />
      <Slider
        label="Tykkelse"
        value={style.weight ?? sample.weight}
        original={original.weight ?? sample.weight}
        min={minWeight}
        max={maxWeight}
        step={10}
        format={(value) => (style.weight === null ? `${value} (som i dag)` : `${value}`)}
        onChange={(weight) => set({ weight })}
        onReset={() => set({ weight: withFont(original, style.font).weight })}
        changed={style.weight !== original.weight}
      />
      <Slider
        label="Bokstavavstand"
        value={style.tracking ?? sample.tracking}
        original={original.tracking ?? sample.tracking}
        min={-50}
        max={80}
        step={2}
        format={formatTracking}
        onChange={(tracking) => set({ tracking })}
        onReset={() => set({ tracking: original.tracking })}
        changed={style.tracking !== original.tracking}
      />
      <Slider
        label="Linjeavstand"
        value={Math.round(style.leading * 100)}
        original={Math.round(original.leading * 100)}
        min={80}
        max={140}
        step={1}
        format={(value) => formatLeading(id, value / 100)}
        onChange={(value) => set({ leading: value / 100 })}
      />
      <ColorPicker value={style.color} onChange={(color) => set({ color })} />

      <details className={styles.advanced}>
        <summary>Flere valg</summary>
        <div className={styles.controls}>
          {font.opticalSize ? (
            <>
              <Options
                label="Optisk størrelse"
                hint="Tilpasser detaljene i bokstavene til størrelsen på teksten."
                value={style.opticalSize === null ? "auto" : "fixed"}
                options={[
                  { value: "auto", label: "Automatisk" },
                  { value: "fixed", label: "Fast" },
                ]}
                onChange={(value) =>
                  set({
                    opticalSize:
                      value === "auto"
                        ? null
                        : Math.min(font.opticalSize![1], Math.round(sample.size * style.size)),
                  })
                }
              />
              {style.opticalSize !== null ? (
                <Slider
                  label="Tegnet for størrelsen"
                  value={style.opticalSize}
                  original={original.opticalSize ?? style.opticalSize}
                  min={font.opticalSize[0]}
                  max={font.opticalSize[1]}
                  step={1}
                  format={(value) => `${value} pt`}
                  onChange={(opticalSize) => set({ opticalSize })}
                />
              ) : null}
            </>
          ) : null}
          {font.softness ? (
            <Slider
              label="Mykhet"
              value={style.softness}
              original={original.softness}
              min={0}
              max={100}
              step={5}
              format={(value) => (value === 0 ? "Skarpe hjørner" : `${value}`)}
              onChange={(softness) => set({ softness })}
            />
          ) : null}
          {font.wonky ? (
            <Options
              label="Skjeve former"
              hint="Gir h, n og m en liten sving, som i gamle boktitler."
              value={style.wonky ? "on" : "off"}
              options={[
                { value: "off", label: "Av" },
                { value: "on", label: "På" },
              ]}
              onChange={(value) => set({ wonky: value === "on" })}
            />
          ) : null}
          {font.digitStyles ? (
            <Options
              label="Siffer"
              value={style.digits}
              options={[
                { value: "default", label: "Skriftens egne" },
                { value: "lining", label: "Like høye" },
                { value: "oldstyle", label: "Gammeldagse" },
              ]}
              onChange={(digits) => set({ digits })}
            />
          ) : null}
          {uniform ? null : (
            <Slider
              label="Tykkelse på uthevet tekst"
              value={style.strong ?? strongToday}
              original={original.strong ?? strongToday}
              min={minWeight}
              max={maxWeight}
              step={10}
              format={(value) => (style.strong === null ? `${value} (som i dag)` : `${value}`)}
              onChange={(strong) => set({ strong })}
              onReset={() => set({ strong: withFont(original, style.font).strong })}
              changed={style.strong !== original.strong}
            />
          )}
          {children}
        </div>
      </details>
      {isSameStyle(style, original) ? null : (
        <button type="button" className={styles.quiet} onClick={() => onChange(original)}>
          Tilbakestill {GROUPS[id].label.toLowerCase()}
        </button>
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  original,
  min,
  max,
  step,
  format,
  onChange,
  onReset = () => onChange(original),
  changed = value !== original,
}: {
  label: string;
  value: number;
  original: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  onReset?: () => void;
  changed?: boolean;
}) {
  const id = useId();
  const nudge = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));
  return (
    <div className={styles.slider}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{format(value)}</output>
      <button
        type="button"
        className={styles.reset}
        aria-label={`Tilbakestill ${label.toLowerCase()}`}
        title="Tilbakestill"
        disabled={!changed}
        onClick={onReset}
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
          aria-valuetext={format(value)}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <button type="button" aria-label={`${label}: mer`} onClick={() => nudge(step)}>
          +
        </button>
      </div>
    </div>
  );
}

function FontPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: FontId;
  onChange: (font: FontId) => void;
}) {
  return (
    <fieldset className={styles.fonts}>
      <legend>{label}</legend>
      {FONT_IDS.map((font) => (
        <button
          key={font}
          type="button"
          aria-pressed={value === font}
          style={{ fontFamily: fontStack(font) }}
          onClick={() => onChange(font)}
        >
          {FONTS[font].label}
        </button>
      ))}
    </fieldset>
  );
}

function Options<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className={styles.options}>
      <legend>{label}</legend>
      {hint ? <p>{hint}</p> : null}
      <div>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Leser fargene fra designsystemet, så de alltid er de samme som i appen. */
function useAppColors() {
  const [colors, setColors] = useState<{
    text: { label: string; hex: string }[];
    backgrounds: string[];
  }>({ text: [], backgrounds: [] });
  useEffect(() => {
    const app = getComputedStyle(document.body);
    const hex = (variable: string) => app.getPropertyValue(variable).trim().toLowerCase();
    setColors({
      text: TEXT_COLORS.map(({ label, variable }) => ({ label, hex: hex(variable) })),
      backgrounds: BACKGROUNDS.map(hex),
    });
  }, []);
  return colors;
}

function ColorPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (color: string | null) => void;
}) {
  const { text, backgrounds } = useAppColors();
  const custom = value !== null && !text.some(({ hex }) => hex === value);
  const lowest = value ? Math.min(...backgrounds.map((hex) => contrast(value, hex))) : null;
  return (
    <fieldset className={styles.colors}>
      <legend>Farge</legend>
      <button type="button" aria-pressed={value === null} onClick={() => onChange(null)}>
        Som i dag
      </button>
      {text.map(({ label, hex }) => (
        <button
          key={hex}
          type="button"
          className={styles.swatch}
          aria-label={label}
          title={label}
          aria-pressed={value === hex}
          style={{ background: hex }}
          onClick={() => onChange(hex)}
        />
      ))}
      <label className={styles.customColor} data-chosen={custom}>
        <input
          type="color"
          value={value ?? text[0]?.hex ?? "#000000"}
          onChange={(event) => onChange(event.target.value.toLowerCase())}
        />
        Egen farge
      </label>
      {lowest !== null ? (
        <p data-warn={lowest < 4.5}>
          Kontrast {lowest.toLocaleString("nb-NO", { maximumFractionDigits: 1 })} : 1.{" "}
          {lowest >= 4.5
            ? "God nok for all tekst."
            : lowest >= 3
              ? "Bare god nok for store overskrifter."
              : "For svak til å leses godt."}
        </p>
      ) : null}
    </fieldset>
  );
}

function Keep({
  setup,
  favorites,
  onSave,
  onRemove,
}: {
  setup: Setup;
  favorites: readonly Favorite[];
  onSave: (name: string) => boolean;
  onRemove: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const trimmed = name.trim();
  const replaces = favorites.some((favorite) => favorite.name === trimmed);
  return (
    <section className={styles.block}>
      <h3>Favoritter</h3>
      <form
        className={styles.saveRow}
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed) return;
          setMessage(
            onSave(trimmed)
              ? `«${trimmed}» er lagret, og ligger ved siden av de andre alternativene.`
              : "Nettleseren lar oss ikke lagre her. Kopier koden under i stedet.",
          );
          setName("");
        }}
      >
        <input
          value={name}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
          placeholder={`Navn på «${setupName(setup)}»`}
          aria-label="Navn på favoritten"
        />
        <button type="submit" disabled={!trimmed}>
          {replaces ? "Erstatt" : "Lagre"}
        </button>
      </form>
      <p role="status">{message}</p>
      {favorites.length > 0 ? (
        <ul>
          {favorites.map((favorite) => (
            <li key={favorite.id}>
              {favorite.name}
              <button
                type="button"
                className={styles.quiet}
                aria-label={`Slett ${favorite.name}`}
                onClick={() => onRemove(favorite.id)}
              >
                Slett
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Share({ setup, onChange }: { setup: Setup; onChange: (setup: Setup) => void }) {
  const [message, setMessage] = useState("");
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setManualCopy(null);
      setMessage(done);
    } catch {
      setManualCopy(text);
      setMessage("Nettleseren lot oss ikke kopiere. Merk teksten under og kopier den selv.");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([describeSetup(setup)], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `typografi-${setupName(setup)
      .toLowerCase()
      .replace(/[^a-zæøå0-9]+/g, "-")}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage("Fila er lastet ned.");
  };
  const open = (text: string) => {
    const found = decodeSetup(text);
    if (found) {
      onChange(found);
      setPasted("");
      setMessage(`Åpnet «${setupName(found)}».`);
    } else {
      setMessage("Fant ikke noe oppsett der. Lim inn hele koden eller lenken.");
    }
  };

  return (
    <section className={styles.block}>
      <h3>Send valget ditt</h3>
      <button
        type="button"
        className={styles.primary}
        onClick={() => copy(describeSetup(setup), "Kopiert. Lim det inn i tråden til Claude.")}
      >
        Kopier valget til Claude
      </button>
      <div className={styles.shareRow}>
        <button
          type="button"
          onClick={() => copy(shareUrl(setup, window.location.origin), "Lenken er kopiert.")}
        >
          Kopier lenke
        </button>
        <button type="button" onClick={download}>
          Last ned fil
        </button>
      </div>
      <p role="status">{message}</p>
      {manualCopy ? (
        <textarea
          readOnly
          value={manualCopy}
          aria-label="Tekst å kopiere"
          onFocus={(event) => event.target.select()}
        />
      ) : null}
      <details className={styles.advanced}>
        <summary>Hent inn et oppsett</summary>
        <div className={styles.controls}>
          <textarea
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            placeholder="Lim inn kode, lenke eller hele teksten"
            aria-label="Kode eller lenke"
          />
          <div className={styles.shareRow}>
            <button type="button" disabled={!pasted.trim()} onClick={() => open(pasted)}>
              Åpne
            </button>
            <button type="button" onClick={() => fileRef.current?.click()}>
              Velg fil
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,text/plain"
            hidden
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) open(await file.text());
            }}
          />
        </div>
      </details>
    </section>
  );
}

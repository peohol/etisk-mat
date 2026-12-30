import { z } from "zod";
import { PALETTE_IDS, PALETTES, RANGES, type ColorRange, type PaletteId } from "./colors";
import {
  FAMILIES,
  FAMILY_IDS,
  isWide,
  MOTIF_IDS,
  MOTIFS,
  type FamilyId,
  type MotifId,
} from "./drawings";
import { SITUATION_IDS, SITUATIONS, type SituationId } from "./situations";

/* Alt som kan stilles på. Utseendet velges for hele familien og kan endres på ett sted. Plasseringen gjelder ett sted. */

export const SHOW = {
  drawing: "Illustrasjon",
  none: "Uten",
  today: "Som i dag",
} as const;
export type Show = keyof typeof SHOW;

export interface Look {
  show: Show;
  family: FamilyId;
  /** «own» er fargene retningen er tegnet for. */
  palette: PaletteId | "own";
  range: ColorRange;
  saturation: number;
  weight: "thin" | "drawn" | "bold";
  detail: "full" | "simple";
  motion: "off" | "on";
  /** Prosent av størrelsen på hvert sted. */
  scale: number;
}
export interface Layout {
  motif: MotifId;
  /** Høyden i piksler. Bredden følger av tegningen. */
  size: number;
  place: "above" | "beside";
  align: "center" | "left";
  x: number;
  y: number;
  gapTitle: number;
  gapText: number;
}
export type Spot = Look & Layout;
export type SpotKey = keyof Spot;
export type SpotValue = Spot[SpotKey];

interface Choice {
  kind: "choice";
  label: string;
  options: Record<string, string>;
}
export interface Range {
  kind: "range";
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}
export type Setting = Choice | Range;
const labels = <Id extends string>(
  ids: readonly Id[],
  source: Record<Id, { mark?: string; label: string }>,
) =>
  Object.fromEntries(
    ids.map((id) => [id, [source[id].mark, source[id].label].filter(Boolean).join(" ")]),
  ) as Record<Id, string>;
const range = (label: string, [min, max, step]: [number, number, number], unit = "px"): Range => ({
  kind: "range",
  label,
  min,
  max,
  step,
  unit,
});

export const SETTINGS: Record<SpotKey, Setting> = {
  show: { kind: "choice", label: "Vis", options: SHOW },
  family: { kind: "choice", label: "Retning", options: labels(FAMILY_IDS, FAMILIES) },
  palette: {
    kind: "choice",
    label: "Fargesett",
    options: { own: "Retningens egne", ...labels(PALETTE_IDS, PALETTES) },
  },
  range: { kind: "choice", label: "Antall farger", options: RANGES },
  saturation: range("Fargestyrke", [0, 150, 5], "%"),
  weight: {
    kind: "choice",
    label: "Strek",
    options: { thin: "Tynnere", drawn: "Som tegnet", bold: "Kraftigere" },
  },
  detail: {
    kind: "choice",
    label: "Detaljer",
    options: { full: "Alle", simple: "Forenklet" },
  },
  motion: { kind: "choice", label: "Animasjon", options: { off: "Av", on: "På" } },
  scale: range("Størrelse på alle", [50, 150, 5], "%"),
  motif: { kind: "choice", label: "Illustrasjon", options: labels(MOTIF_IDS, MOTIFS) },
  size: range("Størrelse", [48, 320, 4]),
  place: {
    kind: "choice",
    label: "Plass",
    options: { above: "Over teksten", beside: "Ved siden av" },
  },
  align: {
    kind: "choice",
    label: "Justering",
    options: { center: "Midtstilt", left: "Til venstre" },
  },
  x: range("Flytt sidelengs", [-120, 120, 2]),
  y: range("Flytt opp og ned", [-60, 60, 2]),
  gapTitle: range("Avstand til overskriften", [0, 64, 2]),
  gapText: range("Avstand til tekst og knapper", [2, 40, 2]),
};
export const LOOK_KEYS = [
  "show",
  "family",
  "scale",
  "palette",
  "range",
  "saturation",
  "weight",
  "detail",
  "motion",
] as const satisfies readonly (keyof Look)[];
export const LAYOUT_KEYS = [
  "motif",
  "size",
  "place",
  "align",
  "x",
  "y",
  "gapTitle",
  "gapText",
] as const satisfies readonly (keyof Layout)[];

export const BASE_LOOK: Look = {
  show: "drawing",
  family: "d",
  palette: "own",
  range: "full",
  saturation: 100,
  weight: "drawn",
  detail: "full",
  motion: "off",
  scale: 100,
};
const BASE_LAYOUT: Omit<Layout, "motif"> = {
  size: 168,
  place: "above",
  align: "center",
  x: 0,
  y: 0,
  gapTitle: 10,
  gapText: 8,
};

/** Bare det som er valgt, og som skiller seg fra utgangspunktet. */
export interface Config {
  all: Partial<Look>;
  spots: Partial<Record<SituationId, Partial<Spot>>>;
}

const settingSchema = (key: SpotKey) => {
  const setting = SETTINGS[key];
  return setting.kind === "range"
    ? z.number().min(setting.min).max(setting.max)
    : z.enum(Object.keys(setting.options) as [string, ...string[]]);
};
/** Ukjente og ugyldige verdier hoppes over, så et gammelt oppsett fortsatt kan åpnes. */
function parseValues(raw: unknown, keys: readonly SpotKey[]): Partial<Spot> {
  if (typeof raw !== "object" || raw === null) return {};
  return Object.fromEntries(
    keys.flatMap((key) => {
      const result = settingSchema(key).safeParse((raw as Record<string, unknown>)[key]);
      return result.success ? [[key, result.data]] : [];
    }),
  );
}
export function parseConfig(raw: unknown): Config {
  const { all, spots } = (raw ?? {}) as { all?: unknown; spots?: Record<string, unknown> };
  return {
    all: parseValues(all, LOOK_KEYS),
    spots: Object.fromEntries(
      SITUATION_IDS.flatMap((id) => {
        const spot = parseValues(spots?.[id], [...LOOK_KEYS, ...LAYOUT_KEYS]);
        return Object.keys(spot).length > 0 ? [[id, spot]] : [];
      }),
    ),
  };
}

/** Utseendet for hele familien. */
export const familyLook = ({ all }: Config): Look => ({ ...BASE_LOOK, ...all });
/** Alt som gjelder på ett sted, uten det som er valgt akkurat der. */
export const inherited = (config: Config, id: SituationId): Spot => ({
  ...BASE_LAYOUT,
  ...familyLook(config),
  ...SITUATIONS[id].layout,
});
export const resolveSpot = (config: Config, id: SituationId): Spot => ({
  ...inherited(config, id),
  ...config.spots[id],
});

export const withAll = (config: Config, values: Partial<Look>): Config => ({
  ...config,
  all: cleaned({ ...config.all, ...values }, BASE_LOOK),
});
/** Setter verdier på ett sted. Det som blir likt resten, lagres ikke, så det følger med når resten endres. */
export function withSpot(config: Config, id: SituationId, values: Partial<Spot>): Config {
  const spot = cleaned({ ...config.spots[id], ...values }, inherited(config, id));
  const { [id]: _, ...others } = config.spots;
  return {
    ...config,
    spots: Object.keys(spot).length > 0 ? { ...others, [id]: spot } : others,
  };
}
export function withoutSpot(config: Config, id: SituationId, keys?: readonly SpotKey[]): Config {
  const { [id]: spot, ...others } = config.spots;
  const kept = Object.fromEntries(
    Object.entries(spot ?? {}).filter(([key]) => keys && !keys.includes(key as SpotKey)),
  );
  return {
    ...config,
    spots: Object.keys(kept).length > 0 ? { ...others, [id]: kept } : others,
  };
}
const cleaned = <T extends object>(values: Partial<T>, base: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(values).filter(([key, value]) => value !== base[key as keyof T]),
  ) as Partial<T>;

/** Samme innhold uansett rekkefølge. */
const canonical = ({ all, spots }: Config) =>
  JSON.stringify([
    LOOK_KEYS.map((key) => all[key] ?? null),
    SITUATION_IDS.map((id) =>
      [...LOOK_KEYS, ...LAYOUT_KEYS].map((key) => spots[id]?.[key] ?? null),
    ),
  ]);
export const isSameConfig = (a: Config, b: Config) => canonical(a) === canonical(b);

export function formatValue(key: SpotKey, value: SpotValue): string {
  const setting = SETTINGS[key];
  if (setting.kind === "range") {
    return setting.unit === "%" ? `${value} %` : `${value} ${setting.unit}`;
  }
  return setting.options[value] ?? String(value);
}
/** Fargesettet som faktisk brukes. */
export const paletteOf = ({ palette, family }: Pick<Look, "palette" | "family">): PaletteId =>
  palette === "own" ? FAMILIES[family].palette : palette;

/** En bred tegning får alltid hele bredden, så noen valg har ingen virkning der. */
export const layoutKeysFor = (id: SituationId, { motif }: Pick<Layout, "motif">) =>
  SITUATIONS[id].copy
    ? LAYOUT_KEYS
    : LAYOUT_KEYS.filter((key) =>
        ["motif", "size", ...(isWide(motif) ? [] : ["x"]), "y"].includes(key),
      );

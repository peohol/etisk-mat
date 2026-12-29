import type { Palette } from "./viz/colors";
import { PALETTES } from "./viz/colors";

/* Alle innstillingene i skårverkstedet. Panelet, lagringen, delingskoden og teksten til Claude utledes av denne lista.
 *
 * Skårene vises på fem slags flater. Hver flate har sin egen form og sine egne mål, så retningene kan blandes. Farger og
 * datagrunnlag er felles. En konfigurasjon inneholder bare det som avviker fra formens egne standardverdier. */

export const SURFACES = {
  card: { label: "Oppskriftskort", where: "Kortene i oversikten, på forsiden og i søket." },
  list: {
    label: "Tette lister",
    where: "Sammenligning, ingrediensoversikt og kalender (prototyper).",
  },
  page: {
    label: "Oppskrift og ingrediens",
    where: "Vurderingene på siden til en rett eller ingrediens.",
  },
  detail: { label: "«Hvorfor?»", where: "Forklaringen man åpner, og delene skåren er bygget av." },
  filter: { label: "Filteret", where: "Der man velger laveste skår i oppskriftsoversikten." },
} as const;
export type Surface = keyof typeof SURFACES;
export const SURFACE_IDS = Object.keys(SURFACES) as Surface[];

export const GROUPS = {
  ...SURFACES,
  color: { label: "Farger", where: "Skårfargene. Gjelder overalt." },
  quality: { label: "Datagrunnlag", where: "Hvordan et svakt grunnlag vises. Gjelder overalt." },
} as const;
export type GroupId = keyof typeof GROUPS;
export const GROUP_IDS = Object.keys(GROUPS) as GroupId[];
export const SHARED_GROUPS = ["color", "quality"] as const satisfies readonly GroupId[];

export const FORMS = {
  today: "I dag",
  refined: "Raffinert stolpe",
  monogram: "Monogram",
  scale: "Måleskala",
  thermo: "Termometer",
  type: "Typografisk",
  ring: "Ring rundt ikonet",
  line: "Én felles linje",
} as const;
export type Form = keyof typeof FORMS;

/** Formene som ikke passer på en flate, er ikke valgbare der. */
const UNFIT: Partial<Record<Surface, readonly Form[]>> = {
  detail: ["line"],
  filter: ["ring", "line"],
};
export const formsFor = (surface: Surface) =>
  (Object.keys(FORMS) as Form[]).filter((form) => !UNFIT[surface]?.includes(form));

export const PARTS = {
  form: "Form",
  text: "Tall, tekst og ikon",
  color: "Farge",
} as const;
export type Part = keyof typeof PARTS;

interface Base {
  label: string;
  /** Ligger bak «Flere valg» i panelet. */
  advanced?: true;
}
export interface RangeSetting extends Base {
  kind: "range";
  min: number;
  max: number;
  step: number;
  unit: "px" | "%" | "°" | "";
}
export interface ChoiceSetting extends Base {
  kind: "choice";
  options: Readonly<Record<string, string>>;
}
type Definition = RangeSetting | ChoiceSetting;
type SurfaceDefinition = Definition & {
  part: Part;
  forms?: readonly Form[];
  surfaces?: readonly Surface[];
};

const range = (label: string, min: number, max: number, unit: RangeSetting["unit"], step = 1) =>
  ({ kind: "range", label, min, max, step, unit }) as const;
const choice = <T extends Readonly<Record<string, string>>>(label: string, options: T) =>
  ({ kind: "choice", label, options }) as const;
const YES_NO = { yes: "Vis", no: "Skjul" } as const;

const READ = ["card", "list", "page", "detail"] as const;
const MANY = ["card", "list", "page"] as const;

/** Innstillingene hver flate har. */
const TEMPLATE = {
  form: { part: "form", ...choice("Form", FORMS) },
  mark: {
    part: "form",
    forms: ["monogram"],
    surfaces: READ,
    ...choice("Motiv", { strokes: "Skrå streker", ribbon: "Slynge, som i logoen" }),
  },
  orient: {
    part: "form",
    forms: ["thermo"],
    surfaces: MANY,
    ...choice("Retning", { horizontal: "Liggende", vertical: "Stående" }),
  },
  layout: {
    part: "form",
    forms: ["refined", "monogram", "scale", "thermo", "type", "ring"],
    surfaces: MANY,
    ...choice("Oppstilling", {
      above: "Tall over grafikken",
      inline: "Alt på én linje",
      column: "Under hverandre",
      figure: "Stort tall først",
    }),
  },
  columns: {
    part: "form",
    forms: ["refined", "monogram", "scale", "thermo", "type", "ring"],
    surfaces: ["card", "page"],
    ...range("Skårer ved siden av hverandre", 1, 4, ""),
  },
  thickness: {
    part: "form",
    forms: ["refined", "monogram", "scale", "thermo", "type", "ring"],
    ...range("Tykkelse", 1, 24, "px", 0.5),
  },
  height: {
    part: "form",
    forms: ["monogram", "scale", "thermo"],
    ...range("Høyde", 6, 80, "px"),
  },
  length: {
    part: "form",
    forms: ["refined", "monogram", "scale", "thermo", "ring"],
    ...range("Bredde", 20, 100, "%", 5),
  },
  radius: {
    part: "form",
    forms: ["refined", "thermo"],
    ...range("Runde ender", 0, 100, "%", 10),
  },
  segments: { part: "form", forms: ["monogram"], ...range("Antall streker", 4, 25, "") },
  gap: { part: "form", forms: ["monogram"], ...range("Luft mellom strekene", 1, 12, "px", 0.5) },
  slant: { part: "form", forms: ["monogram"], ...range("Helling", 0, 60, "°", 5) },
  marker: {
    part: "form",
    forms: ["scale"],
    ...choice("Verdimarkør", {
      needle: "Nål",
      dot: "Prikk",
      diamond: "Rute",
      pointer: "Pil",
    }),
  },
  markerSize: { part: "form", forms: ["scale"], ...range("Størrelse på markøren", 4, 28, "px") },
  trail: {
    part: "form",
    forms: ["scale"],
    ...choice("Strek fram til markøren", { yes: "Ja", no: "Nei" }),
  },
  opening: { part: "form", forms: ["ring"], ...range("Åpning nederst", 0, 140, "°", 10) },
  rule: {
    part: "form",
    forms: ["type"],
    surfaces: READ,
    ...choice("Grafikk", {
      length: "Tynn strek, lengden er skåren",
      under: "Kort fargestrek",
      dot: "Fargeprikk",
      none: "Ingen",
    }),
  },
  ticks: {
    part: "form",
    forms: ["refined", "monogram", "scale", "thermo"],
    ...choice("Merker på skalaen", {
      none: "Ingen",
      ends: "0 og 100",
      bands: "Der nivåene skifter (40 og 65)",
      tens: "Hver tiende",
    }),
  },
  tickText: {
    part: "form",
    forms: ["refined", "monogram", "scale", "thermo"],
    surfaces: ["page", "detail", "filter"],
    ...choice("Tekst under skalaen", {
      none: "Ingen",
      numbers: "Tallene",
      words: "Lav, middels, god",
    }),
  },
  spacing: {
    part: "form",
    surfaces: MANY,
    forms: ["refined", "monogram", "scale", "thermo", "type", "ring", "line"],
    advanced: true,
    ...range("Luft mellom skårene", 2, 48, "px", 2),
  },

  number: { part: "text", ...choice("Tallet", { ...YES_NO, marker: "Ved markøren" }) },
  numberSize: { part: "text", ...range("Størrelse på tallet", 10, 56, "px") },
  numberWeight: { part: "text", ...range("Tykkelse på tallet", 400, 700, "", 20) },
  numberFont: {
    part: "text",
    ...choice("Skrift på tallet", {
      sans: "Source Sans 3",
      serif: "Literata",
      mono: "IBM Plex Mono",
    }),
  },
  approx: {
    part: "text",
    surfaces: READ,
    advanced: true,
    ...choice("Tegn for «omtrent»", { yes: "~ foran alle tall", no: "Ikke noe tegn" }),
  },
  word: { part: "text", surfaces: READ, ...choice("Vurdering med ord", YES_NO) },
  name: { part: "text", surfaces: ["card", "list"], ...choice("Navn på det som vurderes", YES_NO) },
  icon: {
    part: "text",
    ...choice("Ikon", { color: "I farger", mono: "Én farge", none: "Ingen" }),
  },
  iconSize: { part: "text", ...range("Størrelse på ikonet", 12, 48, "px") },
  iconPlace: {
    part: "text",
    forms: ["thermo", "ring"],
    surfaces: MANY,
    ...choice("Plass til ikonet", { left: "Foran", inside: "Inne i grafikken" }),
  },

  tint: {
    part: "color",
    surfaces: READ,
    ...choice("Hva som har skårfarge", {
      graphic: "Grafikken",
      number: "Tallet",
      both: "Grafikken og tallet",
      field: "Hele flaten bak",
      none: "Ingenting",
    }),
  },
  track: {
    part: "color",
    forms: ["refined", "monogram", "scale", "thermo", "ring"],
    ...choice("Den tomme delen", {
      sand: "Sand",
      line: "Lys strek",
      soft: "Lys skårfarge",
      outline: "Bare omriss",
      none: "Usynlig",
    }),
  },
  dots: {
    part: "form",
    surfaces: ["filter"],
    forms: ["refined", "monogram", "scale", "thermo", "type"],
    ...choice("Prikk for hver oppskrift", { yes: "Vis", no: "Skjul" }),
  },
} as const satisfies Record<string, SurfaceDefinition>;
export type Key = keyof typeof TEMPLATE;
export const KEYS = Object.keys(TEMPLATE) as Key[];
const template = (key: Key): SurfaceDefinition => TEMPLATE[key];

const SHARED = {
  color: {
    palette: choice(
      "Fargeskala",
      Object.fromEntries(Object.entries(PALETTES).map(([id, { label }]) => [id, label])) as Record<
        Palette,
        string
      >,
    ),
    steps: choice("Overgang", {
      smooth: "Glir jevnt",
      bands: "Tre farger, én per nivå",
    }),
    saturation: range("Fargemetning", 0, 150, "%", 10),
  },
  quality: {
    style: choice("Slik vises det", {
      signal: "A: et lite tegn når det trengs",
      texture: "B: skravering i grafikken",
      meter: "C: egen måler ved siden av",
      text: "C: egen tekst ved siden av",
    }),
    overview: choice("I kort og lister, vis det for", {
      none: "Ingen",
      prelim: "Foreløpige skårer",
      low: "Foreløpige og svakt grunnlag",
      all: "Alle skårer",
    }),
    page: choice("På siden til retten, vis det for", {
      prelim: "Foreløpige skårer",
      low: "Foreløpige og svakt grunnlag",
      all: "Alle skårer",
    }),
    sign: choice("Tegnet", {
      circa: "«ca.» foran tallet",
      ring: "Åpen ring",
      question: "Spørsmålstegn",
    }),
    words: choice("Ordene", {
      basis: "«Svakt grunnlag»",
      today: "«Lav sikkerhet» (i dag)",
    }),
  },
} as const;

type SharedId = {
  [G in keyof typeof SHARED]: `${G}_${keyof (typeof SHARED)[G] & string}`;
}[keyof typeof SHARED];
export type SettingId = `${Surface}_${Key}` | SharedId;

export type Setting = Definition & {
  id: SettingId;
  group: GroupId;
  key: string;
  part?: Part;
  forms?: readonly Form[];
};

const ALL: readonly Setting[] = [
  ...SURFACE_IDS.flatMap((surface) =>
    KEYS.filter((key) => template(key).surfaces?.includes(surface) ?? true).map((key) => {
      const definition = template(key);
      // Bare måleskalaen har en markør som tallet kan stå ved.
      const options =
        key === "form"
          ? { options: Object.fromEntries(formsFor(surface).map((form) => [form, FORMS[form]])) }
          : {};
      return { ...definition, ...options, id: `${surface}_${key}`, group: surface, key } as Setting;
    }),
  ),
  ...SHARED_GROUPS.flatMap((group) =>
    Object.entries(SHARED[group]).map(
      ([key, definition]) => ({ ...definition, id: `${group}_${key}`, group, key }) as Setting,
    ),
  ),
];
const BY_ID = new Map(ALL.map((setting) => [setting.id, setting]));
export const SETTING_IDS = ALL.map(({ id }) => id);

export function setting(id: SettingId): Setting {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Ukjent innstilling: ${id}`);
  return found;
}
export const settingsIn = (group: GroupId) =>
  SETTING_IDS.filter((id) => setting(id).group === group);

export type Value = string | number;
/** Bare det som avviker fra standardverdiene til formen. En tom konfigurasjon er dagens design. */
export type ScoreConfig = { [Id in SettingId]?: Value };

type ValueOf<D> = D extends { kind: "range" }
  ? number
  : D extends { options: infer O }
    ? keyof O & string
    : never;
/** Alle verdiene til én flate, ferdig regnet ut. */
export type SurfaceDesign = { [K in Key]: ValueOf<(typeof TEMPLATE)[K]> };
export type ColorDesign = {
  [K in keyof (typeof SHARED)["color"]]: ValueOf<(typeof SHARED)["color"][K]>;
};
export type QualityDesign = {
  [K in keyof (typeof SHARED)["quality"]]: ValueOf<(typeof SHARED)["quality"][K]>;
};

const BASE: SurfaceDesign = {
  form: "today",
  mark: "strokes",
  orient: "horizontal",
  layout: "above",
  columns: 4,
  thickness: 6,
  height: 14,
  length: 100,
  radius: 100,
  segments: 10,
  gap: 3,
  slant: 45,
  marker: "needle",
  markerSize: 14,
  trail: "no",
  opening: 90,
  rule: "under",
  ticks: "none",
  tickText: "none",
  spacing: 14,
  number: "yes",
  numberSize: 15,
  numberWeight: 600,
  numberFont: "sans",
  approx: "no",
  word: "no",
  name: "no",
  icon: "color",
  iconSize: 20,
  iconPlace: "left",
  tint: "graphic",
  track: "sand",
  dots: "no",
};

type Patch = Partial<SurfaceDesign>;
const ON_SURFACE: Record<Surface, Patch> = {
  card: {},
  list: { layout: "inline", numberSize: 14, iconSize: 16, thickness: 4, spacing: 12 },
  page: {
    columns: 2,
    numberSize: 22,
    iconSize: 24,
    word: "yes",
    name: "yes",
    spacing: 28,
    thickness: 8,
  },
  detail: {
    numberSize: 30,
    iconSize: 32,
    word: "yes",
    name: "yes",
    thickness: 8,
    tickText: "words",
    ticks: "bands",
  },
  filter: { numberSize: 14, iconSize: 18, thickness: 6, dots: "yes" },
};

/** Standardverdiene til hver form, felles og for hver flate. */
const FORM_VALUES: Record<Form, Patch & { on?: Partial<Record<Surface, Patch>> }> = {
  today: {},
  refined: {
    on: {
      card: { thickness: 4 },
      page: { thickness: 6 },
    },
  },
  monogram: {
    thickness: 3.5,
    height: 12,
    gap: 3.5,
    on: {
      card: { segments: 10, thickness: 2.5, gap: 1.75, height: 10, spacing: 10 },
      list: { segments: 10, thickness: 2.5, gap: 2.5, height: 10 },
      page: { segments: 20, thickness: 5.5, gap: 7.5, height: 18 },
      detail: { segments: 20, thickness: 5, gap: 7, height: 20 },
      filter: { segments: 20, thickness: 4, gap: 5, height: 14 },
    },
  },
  scale: {
    thickness: 1.5,
    height: 8,
    track: "line",
    ticks: "bands",
    on: {
      card: { markerSize: 13, height: 7, trail: "yes" },
      list: { markerSize: 12, height: 6, trail: "yes" },
      page: {
        columns: 1,
        layout: "inline",
        markerSize: 18,
        height: 10,
        spacing: 18,
        tickText: "words",
        trail: "yes",
      },
      detail: { markerSize: 22, height: 12, trail: "yes" },
      filter: { ticks: "none" },
    },
  },
  thermo: {
    iconPlace: "inside",
    thickness: 9,
    ticks: "bands",
    track: "outline",
    on: {
      card: { orient: "vertical", thickness: 8, height: 34, iconSize: 18, layout: "inline" },
      list: { thickness: 7, iconSize: 16, ticks: "none" },
      page: { thickness: 12, iconSize: 24 },
      detail: { thickness: 14, iconSize: 30 },
      filter: { thickness: 10, ticks: "none" },
    },
  },
  type: {
    numberFont: "serif",
    numberWeight: 520,
    thickness: 2,
    on: {
      card: { numberSize: 21, iconSize: 18, layout: "above", rule: "under" },
      list: { numberSize: 17, iconSize: 16, rule: "under" },
      page: { numberSize: 38, iconSize: 20, layout: "figure", rule: "length" },
      detail: { numberSize: 52, iconSize: 24, rule: "length" },
      filter: { numberSize: 20, thickness: 2 },
    },
  },
  ring: {
    iconPlace: "inside",
    thickness: 3.5,
    layout: "inline",
    on: {
      card: { iconSize: 18, thickness: 3, spacing: 6 },
      list: { iconSize: 16, thickness: 2.5 },
      page: { iconSize: 30, thickness: 5, layout: "figure" },
      detail: { iconSize: 40, thickness: 6 },
    },
  },
  line: { thickness: 1.5, ticks: "bands", iconSize: 22, on: { page: { iconSize: 26 } } },
};

const COLOR_BASE: ColorDesign = { palette: "today", steps: "smooth", saturation: 100 };
const QUALITY_BASE: QualityDesign = {
  style: "signal",
  overview: "low",
  page: "low",
  sign: "circa",
  words: "basis",
};

export const formOf = (config: ScoreConfig, surface: Surface): Form =>
  (config[`${surface}_form`] as Form | undefined) ?? "today";

function withOverrides<T extends object>(base: T, config: ScoreConfig, group: GroupId): T {
  const own = Object.keys(base).flatMap((key) => {
    const value = config[`${group}_${key}` as SettingId];
    return value === undefined ? [] : [[key, value]];
  });
  return { ...base, ...Object.fromEntries(own) };
}

export function surfaceDesign(config: ScoreConfig, surface: Surface): SurfaceDesign {
  const { on, ...common } = FORM_VALUES[formOf(config, surface)];
  return withOverrides(
    { ...BASE, ...ON_SURFACE[surface], ...common, ...on?.[surface] },
    config,
    surface,
  );
}
export const colorDesign = (config: ScoreConfig) => withOverrides(COLOR_BASE, config, "color");
export const qualityDesign = (config: ScoreConfig) =>
  withOverrides(QUALITY_BASE, config, "quality");

/** Verdien som faktisk brukes, også når den ikke er satt i konfigurasjonen. */
export function valueOf(config: ScoreConfig, id: SettingId): Value {
  const { group, key } = setting(id);
  const all =
    group === "color"
      ? colorDesign(config)
      : group === "quality"
        ? qualityDesign(config)
        : surfaceDesign(config, group);
  return (all as Record<string, Value>)[key]!;
}

/** Innstillingene som har noe å si for formen som er valgt. */
export function relevantSettings(config: ScoreConfig, group: GroupId): SettingId[] {
  return settingsIn(group).filter((id) => {
    const { forms, key } = setting(id);
    if (group === "color") return true;
    if (group === "quality") {
      return key !== "sign" || qualityDesign(config).style === "signal";
    }
    const design = surfaceDesign(config, group as Surface);
    if (key === "form") return true;
    if (design.form === "today" || (forms && !forms.includes(design.form))) return false;
    const strokes = design.form !== "monogram" || design.mark === "strokes";
    switch (key) {
      case "segments":
      case "gap":
      case "ticks":
      case "tickText":
        return strokes;
      case "numberSize":
      case "numberWeight":
      case "numberFont":
      case "approx":
        return design.number !== "no";
      case "number":
        return true;
      case "iconSize":
      case "iconPlace":
        return design.icon !== "none";
      default:
        return true;
    }
  });
}

/** Innstillingene i ett sett grupper, tatt ut av en konfigurasjon. */
const pickGroups = (config: ScoreConfig, keep: (group: GroupId) => boolean): ScoreConfig =>
  Object.fromEntries(
    SETTING_IDS.filter((id) => config[id] !== undefined && keep(setting(id).group)).map((id) => [
      id,
      config[id],
    ]),
  );

/** Bytter ut én gruppe med den samme gruppa fra et annet design. */
export const withGroupFrom = (
  config: ScoreConfig,
  group: GroupId,
  source: ScoreConfig,
): ScoreConfig => ({
  ...pickGroups(config, (id) => id !== group),
  ...pickGroups(source, (id) => id === group),
});

/** Setter én verdi. En ny form starter med sine egne mål, siden målene til den gamle ikke passer. */
export function withSetting(config: ScoreConfig, id: SettingId, value: Value): ScoreConfig {
  const { group, key } = setting(id);
  if (key === "form") {
    return { ...pickGroups(config, (other) => other !== group), [id]: value };
  }
  const { [id]: _old, ...rest } = config;
  return valueOf(rest, id) === value ? rest : { ...rest, [id]: value };
}

/** Tar bort én verdi, eller setter den til det den er i `original`. */
export const withSettingFrom = (config: ScoreConfig, id: SettingId, original: ScoreConfig) =>
  withSetting(config, id, valueOf(original, id));

export const isSameConfig = (
  a: ScoreConfig,
  b: ScoreConfig,
  groups: readonly GroupId[] = GROUP_IDS,
) => groups.every((group) => settingsIn(group).every((id) => valueOf(a, id) === valueOf(b, id)));

/** Leser en ukjent samling verdier, og kaster det som ikke er gyldig. */
export function parseConfig(raw: unknown): ScoreConfig {
  if (typeof raw !== "object" || raw === null) return {};
  const entries = raw as Record<string, unknown>;
  return Object.fromEntries(
    SETTING_IDS.filter((id) => isValid(setting(id), entries[id])).map((id) => [id, entries[id]]),
  );
}

function isValid(definition: Definition, value: unknown): value is Value {
  return definition.kind === "range"
    ? typeof value === "number" && value >= definition.min && value <= definition.max
    : typeof value === "string" && Object.hasOwn(definition.options, value);
}

/** Verdien slik den vises for mennesker. */
export function formatValue(id: SettingId, value: Value): string {
  const definition = setting(id);
  if (definition.kind === "choice") return definition.options[value] ?? String(value);
  const number = Number(value).toLocaleString("nb-NO");
  if (definition.unit === "") return number;
  return definition.unit === "°" ? `${number}°` : `${number} ${definition.unit}`;
}

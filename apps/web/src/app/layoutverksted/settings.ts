/* Alle innstillingene i layoutverkstedet. Panelet, lagringen, delingskoden, teksten til Claude og CSS-en utledes
 * av denne lista. En innstilling som ikke er satt, betyr «som i dag». */

export const GROUPS = {
  shape: { label: "Form", where: "Hjørner på bilder, flater, knapper og etiketter." },
  surface: { label: "Flater og linjer", where: "Bakgrunner, rammer, skillelinjer og skygger." },
  space: { label: "Avstand og tetthet", where: "Marger, mellomrom og bredde på alle sidene." },
  nav: { label: "Navigasjon", where: "Menyen øverst, og fanene nederst på mobil." },
  home: { label: "Forside", where: "Rekkefølge og oppbygging på forsiden." },
  card: { label: "Oppskriftskort", where: "Kortene i oversikten, på forsiden og i søket." },
  filter: { label: "Søk og filtre", where: "Filterpanelet i oppskriftsoversikten." },
  recipe: { label: "Oppskriftsside", where: "Toppen av siden og rekkefølgen på innholdet." },
  ingredients: { label: "Ingrediensliste", where: "Mengdene og ingrediensene i en oppskrift." },
  steps: { label: "Fremgangsmåte", where: "Stegene på oppskriftssiden." },
  heading: { label: "Seksjoner", where: "Overskrift og flate for hver del av en side." },
  facts: { label: "Tall og skårer", where: "Næring, miljø, pris og vurderinger." },
  catalog: { label: "Ingrediensoversikt", where: "Siden med alle ingrediensene." },
  cook: { label: "Matlagingsmodus", where: "Den veiledede matlagingen, steg for steg." },
  lists: {
    label: "Mine lister",
    where: "Favoritter, handleliste, kalender og «Hva kan jeg lage?».",
  },
  controls: { label: "Knapper", where: "Knapper, merkelapper og filterknapper." },
} as const;

export type GroupId = keyof typeof GROUPS;
export const GROUP_IDS = Object.keys(GROUPS) as GroupId[];

/** Gruppene som gjelder overalt, og som holder en blanding av retninger sammen. */
export const SHARED_GROUPS: readonly GroupId[] = ["shape", "surface", "space"];
export const PART_GROUPS = GROUP_IDS.filter((id) => !SHARED_GROUPS.includes(id));

/** Fargene fra dagens palett. Verdien er en variabel i designsystemet, så paletten har ett hjem. */
export const COLORS = {
  none: { label: "Ingen", css: "transparent" },
  background: { label: "Havre", css: "var(--em-bg)" },
  paper: { label: "Papir", css: "var(--em-surface)" },
  cream: { label: "Krem", css: "var(--em-surface-2)" },
  sand: { label: "Sand", css: "var(--em-surface-sunken)" },
  green: { label: "Lys grønn", css: "var(--em-accent-soft)" },
  blue: { label: "Lys blå", css: "var(--em-data-soft)" },
  yellow: { label: "Lys gul", css: "var(--em-warn-soft)" },
} as const;
export const LINE_COLORS = {
  line: { label: "Lys strek", css: "var(--em-line)" },
  strong: { label: "Mørkere strek", css: "var(--em-line-strong)" },
  ink: { label: "Blekk", css: "var(--em-ink)" },
  accent: { label: "Fjordgrønn", css: "var(--em-accent)" },
  clay: { label: "Terrakotta", css: "var(--em-title)" },
} as const;

interface Base {
  group: GroupId;
  label: string;
  /** Ligger bak «Flere valg» i panelet. */
  advanced?: true;
}
export interface RangeSetting extends Base {
  kind: "range";
  min: number;
  max: number;
  step: number;
  /** Der glideren starter når innstillingen er «som i dag». */
  today: number;
  unit: "px" | "%" | "";
}
export interface ChoiceSetting extends Base {
  kind: "choice";
  options: Readonly<Record<string, string>>;
}
export interface ColorSetting extends Base {
  kind: "color";
  palette: Readonly<Record<string, { label: string; css: string }>>;
}
export type Setting = RangeSetting | ChoiceSetting | ColorSetting;

const px = (group: GroupId, label: string, min: number, max: number, today: number, step = 1) =>
  ({ kind: "range", group, label, min, max, step, today, unit: "px" }) as const;
const percent = (
  group: GroupId,
  label: string,
  min: number,
  max: number,
  today: number,
  step = 5,
) => ({ kind: "range", group, label, min, max, step, today, unit: "%" }) as const;
const count = (group: GroupId, label: string, min: number, max: number, today: number) =>
  ({ kind: "range", group, label, min, max, step: 1, today, unit: "" }) as const;
const choice = <T extends Readonly<Record<string, string>>>(
  group: GroupId,
  label: string,
  options: T,
) => ({ kind: "choice", group, label, options }) as const;
const color = (group: GroupId, label: string) =>
  ({ kind: "color", group, label, palette: COLORS }) as const;
const lineColor = (group: GroupId, label: string) =>
  ({ kind: "color", group, label, palette: LINE_COLORS }) as const;
const advanced = <T extends Setting>(setting: T) => ({ ...setting, advanced: true }) as const;

const YES_NO = { yes: "Ja", no: "Nei" } as const;

export const SETTINGS = {
  // Form
  imageRadius: px("shape", "Bilder", 0, 28, 14),
  surfaceRadius: px("shape", "Kort og flater", 0, 28, 18),
  controlRadius: px("shape", "Knapper og felt", 0, 24, 24),
  chipRadius: px("shape", "Etiketter og filtre", 0, 18, 18),

  // Flater og linjer
  page: choice("surface", "Sidebakgrunn", {
    coast: "Kystlys (i dag)",
    flat: "Ren havre",
    paper: "Papir",
  }),
  surface: color("surface", "Flate bak innholdet"),
  shadow: percent("surface", "Skygge", 0, 100, 40),
  border: px("surface", "Ramme", 0, 3, 0, 0.5),
  borderColor: lineColor("surface", "Farge på rammen"),
  rule: choice("surface", "Skillelinjer", {
    none: "Ingen",
    solid: "Hel",
    dotted: "Prikket",
    double: "Dobbel",
  }),
  ruleWidth: advanced(px("surface", "Tykkelse på linjene", 0.5, 4, 1, 0.5)),
  ruleColor: advanced(lineColor("surface", "Farge på linjene")),
  surfaceAlpha: advanced(percent("surface", "Dekkevne på flatene", 0, 100, 100)),

  // Avstand og tetthet
  density: percent("space", "Tetthet (lavere er tettere)", 60, 140, 100),
  pad: px("space", "Marg inne i flatene", 0, 40, 16),
  gap: px("space", "Mellom elementer", 4, 32, 14),
  sectionGap: px("space", "Mellom seksjoner", 8, 72, 22),
  cardGap: px("space", "Mellom kort", 0, 48, 20),
  maxWidth: px("space", "Største bredde på siden", 880, 1440, 1180, 20),

  // Navigasjon
  nav: choice("nav", "Menyen øverst", {
    line: "Strek under valgt",
    text: "Bare tekst",
    index: "Registerfaner",
    slim: "Lav og tett",
  }),
  tabs: choice("nav", "Faner på mobil", {
    line: "Strek over valgt",
    text: "Bare tekst",
    index: "Registerfaner",
    slim: "Lave",
  }),
  mobileTop: choice("nav", "Toppmenyen på mobil", { none: "Fjernet" }),

  // Forside
  home: choice("home", "Oppbygging", {
    calm: "Som i dag, roligere",
    editorial: "Bokomslag med stort bilde",
    plate: "Plansje og innholdsliste",
    tool: "Søk og snarveier først",
  }),
  homeTitle: choice("home", "Overskrift", { brand: "«Etisk mat», med logoen på mobil" }),

  // Oppskriftskort
  card: choice("card", "Oppsett", {
    clean: "Bilde over tekst",
    photo: "Stort bilde, ingen flate",
    plate: "Innrammet plansje",
    row: "Rad med lite bilde",
  }),
  cardRatio: choice("card", "Bildeformat", {
    "4 / 5": "Stående 4:5",
    "1 / 1": "Kvadrat",
    "4 / 3": "4:3",
    "3 / 2": "3:2",
    "16 / 9": "Bredt 16:9",
  }),
  cardImage: choice("card", "Bildets plass", { top: "Over", bottom: "Under", right: "Til høyre" }),
  cardFeature: choice("card", "Første kort stort", YES_NO),
  cardScores: choice("card", "Skårer", {
    below: "Under teksten",
    image: "På bildet",
    title: "Rett under tittelen",
  }),
  cardDesc: choice("card", "Beskrivelse", { yes: "Vis", no: "Skjul" }),
  cardTitle: px("card", "Størrelse på tittelen", 14, 30, 18, 0.5),
  cardColsDesktop: count("card", "Kolonner på PC", 1, 5, 3),
  cardColsTablet: count("card", "Kolonner på nettbrett", 1, 4, 2),
  cardColsMobile: count("card", "Kolonner på mobil", 1, 2, 1),
  cardThumb: advanced(px("card", "Bredde på bildet i rader", 56, 200, 96, 4)),
  cardCrop: advanced(
    choice("card", "Beskjæring av bildet", {
      center: "Midten",
      top: "Øverst",
      bottom: "Nederst",
      zoom: "Tett på maten",
    }),
  ),
  cardSurface: advanced(color("card", "Egen flate på kortene")),
  cardBorder: advanced(px("card", "Egen ramme på kortene", 0, 3, 0, 0.5)),
  cardPad: advanced(px("card", "Egen marg i kortene", 0, 32, 14)),

  // Søk og filtre
  filter: choice("filter", "Filterpanelet", {
    side: "Ved siden av lista",
    drawer: "Bak en knapp",
  }),
  filterMobile: choice("filter", "På mobil", {
    open: "Alltid åpent",
    button: "Bak en knapp",
    window: "I et eget vindu",
  }),
  filterRail: choice("filter", "Panelet på PC", { fit: "Aldri under kanten, toner ut" }),
  avoid: choice("filter", "Allergenvinduet", { compact: "Alt synlig uten rulling" }),
  filterStyle: choice("filter", "Valgene", {
    box: "Rute med strek",
    text: "Tekst med hake",
    tint: "Lys flate",
  }),

  // Oppskriftsside
  hero: choice("recipe", "Toppen av siden", {
    below: "Tittel under bildet",
    side: "Tekst og bilde side om side",
    plate: "Innrammet plansje",
    compact: "Lite bilde ved tittelen",
    above: "Tittel over bildet, etiketter på bildet",
  }),
  heroRatio: choice("recipe", "Bildeformat", {
    "4 / 5": "Stående 4:5",
    "1 / 1": "Kvadrat",
    "3 / 2": "3:2",
    "2 / 1": "Bredt 2:1",
  }),
  detail: choice("recipe", "Innholdet", {
    rail: "Tall i egen spalte",
    book: "Ingredienser ved siden av stegene",
    three: "Tre spalter",
    single: "Én spalte",
  }),
  actions: choice("recipe", "Handlinger på mobil", {
    flow: "Under tittelen",
    bar: "Fast nederst",
  }),
  jump: choice("recipe", "Hoppmeny", YES_NO),
  categories: choice("recipe", "Rettstype og måltid", { hide: "Skjul" }),
  heroScores: choice("recipe", "Skårer i toppen", YES_NO),
  notes: choice("recipe", "Forklaringer", { open: "Alltid synlige", folded: "Bak en knapp" }),

  // Ingrediensliste
  ingredients: choice("ingredients", "Oppsett", {
    table: "Tabell",
    free: "Åpen, uten linjer",
    register: "Register med prikker",
    tight: "Tett",
  }),
  ingredientSize: px("ingredients", "Tekststørrelse", 13, 19, 14, 0.5),
  ingredientSurface: color("ingredients", "Egen flate"),

  // Fremgangsmåte
  steps: choice("steps", "Oppsett", {
    line: "Linjer mellom stegene",
    numeral: "Store tall",
    margin: "Tall og opplysninger i margen",
    tight: "Tett",
  }),
  stepSize: px("steps", "Tekststørrelse", 13, 21, 14, 0.5),
  stepFont: choice("steps", "Skrift", { sans: "Source Sans 3", serif: "Literata" }),

  // Seksjoner
  heading: choice("heading", "Overskrifter", {
    plain: "Rolig",
    large: "Stor",
    icon: "Ikon og dobbel strek",
    small: "Liten med strek",
  }),
  sectionSurface: color("heading", "Egen flate på seksjonene"),
  sectionBorder: advanced(px("heading", "Egen ramme på seksjonene", 0, 3, 0, 0.5)),

  // Tall og skårer
  facts: choice("facts", "Tabellene", {
    line: "Linjer",
    register: "Register med prikker",
    tight: "Tett",
  }),
  scores: choice("facts", "Vurderingene", {
    grid: "Rutenett",
    list: "Liste",
    row: "Alle på én rad",
  }),

  // Ingrediensoversikt
  catalog: choice("catalog", "Oppsett", {
    rows: "Rader",
    photos: "Store bilder",
    register: "Register med prikker",
    tight: "Tett navneliste",
  }),
  catalogOpen: choice("catalog", "Åpne kategorier", YES_NO),
  catalogIndex: choice("catalog", "Liste over kategoriene øverst", YES_NO),

  // Matlagingsmodus
  cook: choice("cook", "Oppsett", {
    calm: "Roligere kort",
    book: "Bokside uten kort",
    margin: "Steg i margen",
    focus: "Bare steget",
  }),
  cookBar: choice("cook", "«Neste»-knappen", {
    flow: "Under steget",
    bar: "Fast nederst",
  }),
  cookSize: px("cook", "Tekststørrelse på steget", 18, 40, 27),

  // Mine lister
  lists: choice("lists", "Oppsett", {
    line: "Linjer",
    photos: "Større bilder",
    register: "Register med prikker",
    tight: "Tett",
  }),
  matches: choice("lists", "Forslag til retter", { card: "Kort med sektordiagram" }),
  pantry: choice("lists", "Ingrediensene du har", { tight: "Tett" }),

  // Knapper og etiketter
  button: choice("controls", "Knapper", {
    flat: "Fylt",
    outline: "Omriss",
    underline: "Understreket tekst",
  }),
  chip: choice("controls", "Merkelapper", {
    tint: "Lys flate",
    outline: "Tynn ramme",
    text: "Bare tekst",
  }),
} as const satisfies Record<string, Setting>;

export type SettingId = keyof typeof SETTINGS;
export const SETTING_IDS = Object.keys(SETTINGS) as SettingId[];

type ValueOf<S> = S extends { kind: "range" }
  ? number
  : S extends { options: infer O }
    ? keyof O & string
    : S extends { palette: infer P }
      ? keyof P & string
      : never;

/** Bare det som skiller seg fra dagens design. */
export type LayoutConfig = { [Id in SettingId]?: ValueOf<(typeof SETTINGS)[Id]> };

export const setting = (id: SettingId): Setting => SETTINGS[id];
export const settingsIn = (group: GroupId) =>
  SETTING_IDS.filter((id) => SETTINGS[id].group === group);

/** Innstillingene i ett sett grupper, tatt ut av en konfigurasjon. */
export function pickGroups(config: LayoutConfig, groups: readonly GroupId[]): LayoutConfig {
  return Object.fromEntries(
    SETTING_IDS.filter((id) => config[id] !== undefined && groups.includes(SETTINGS[id].group)).map(
      (id) => [id, config[id]],
    ),
  );
}

/** Bytter ut én gruppe med den samme gruppa fra en annen layout. */
export function withGroupFrom(
  config: LayoutConfig,
  group: GroupId,
  source: LayoutConfig,
): LayoutConfig {
  return {
    ...pickGroups(
      config,
      GROUP_IDS.filter((id) => id !== group),
    ),
    ...pickGroups(source, [group]),
  };
}

export function withSetting<Id extends SettingId>(
  config: LayoutConfig,
  id: Id,
  value: LayoutConfig[Id] | undefined,
): LayoutConfig {
  const { [id]: _old, ...rest } = config;
  return value === undefined ? rest : { ...rest, [id]: value };
}

export const isSameConfig = (
  a: LayoutConfig,
  b: LayoutConfig,
  groups: readonly GroupId[] = GROUP_IDS,
) => SETTING_IDS.every((id) => !groups.includes(SETTINGS[id].group) || a[id] === b[id]);

/** Leser en ukjent samling verdier, og kaster det som ikke er gyldig, for eksempel fra en eldre utgave. */
export function parseConfig(raw: unknown): LayoutConfig {
  if (typeof raw !== "object" || raw === null) return {};
  const entries = raw as Record<string, unknown>;
  return Object.fromEntries(
    SETTING_IDS.filter((id) => isValid(setting(id), entries[id])).map((id) => [id, entries[id]]),
  );
}

function isValid(definition: Setting, value: unknown): boolean {
  if (definition.kind === "range") {
    return typeof value === "number" && value >= definition.min && value <= definition.max;
  }
  const allowed = definition.kind === "choice" ? definition.options : definition.palette;
  return typeof value === "string" && Object.hasOwn(allowed, value);
}

/** Verdien slik den vises for mennesker. */
export function formatValue(id: SettingId, value: LayoutConfig[SettingId]): string {
  const definition = setting(id);
  if (value === undefined) return "som i dag";
  if (definition.kind === "range") {
    const number = Number(value).toLocaleString("nb-NO");
    return definition.unit ? `${number} ${definition.unit}` : number;
  }
  return definition.kind === "choice"
    ? (definition.options[value] ?? String(value))
    : (definition.palette[value]?.label ?? String(value));
}

const kebab = (id: string) => id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** Attributter på `<html>` og verdier til CSS-variabler. Reglene som bruker dem, står i variants.css. */
export function toDocument(config: LayoutConfig): {
  attributes: Record<string, string>;
  variables: Record<string, string>;
} {
  const attributes: Record<string, string> = {};
  const variables: Record<string, string> = {};
  const set = SETTING_IDS.filter((id) => config[id] !== undefined);
  if (set.length === 0) return { attributes, variables };
  for (const id of set) {
    const definition = setting(id);
    const value = String(config[id]);
    if (definition.kind === "range") {
      variables[`--lx-${kebab(id)}`] =
        definition.unit === "%" ? String(Number(value) / 100) : `${value}${definition.unit}`;
      if (definition.unit === "") attributes[`data-lx-${kebab(id)}`] = String(value);
    } else if (definition.kind === "color") {
      variables[`--lx-${kebab(id)}`] = definition.palette[value]?.css ?? "transparent";
    } else {
      attributes[`data-lx-${kebab(id)}`] = value;
      if (value.includes("/")) variables[`--lx-${kebab(id)}`] = value;
    }
  }
  attributes["data-lx"] = set.map(kebab).join(" ");
  const bare = BARE_SCOPES.filter(({ surface, border }) => {
    const own = config[surface] ?? config.surface;
    return own === "none" && !(config[border] ?? config.border) && !config.shadow;
  }).map(({ name }) => name);
  if (bare.length > 0) attributes["data-lx-bare"] = bare.join(" ");
  return { attributes, variables };
}

/** Uten flate, ramme og skygge skal innholdet stå i flukt med resten av siden, ikke rykkes inn. */
const BARE_SCOPES = [
  { name: "surface", surface: "surface", border: "border" },
  { name: "card", surface: "cardSurface", border: "cardBorder" },
  { name: "section", surface: "sectionSurface", border: "sectionBorder" },
  { name: "ingredients", surface: "ingredientSurface", border: "sectionBorder" },
] as const satisfies readonly { name: string; surface: SettingId; border: SettingId }[];

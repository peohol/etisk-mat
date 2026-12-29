import {
  GROUP_IDS,
  isSameConfig,
  withGroupFrom,
  type GroupId,
  type LayoutConfig,
} from "./settings";

/* Layoutretningene. Hver av dem er bare et sett verdier over dagens design, så alt kan blandes og justeres. */

export const PRESET_IDS = ["today", "a", "b", "c", "d", "own", "best"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

/** Det første forslaget er erstattet, men beholdes så gamle lenker og favoritter virker. */
export const SHOWN_PRESETS = PRESET_IDS.filter((id) => id !== "best");

export interface Preset {
  mark: string;
  label: string;
  idea: string;
  config: LayoutConfig;
}

const refined: LayoutConfig = {
  imageRadius: 6,
  surfaceRadius: 8,
  controlRadius: 8,
  chipRadius: 5,
  page: "flat",
  surface: "paper",
  shadow: 0,
  border: 0,
  rule: "solid",
  density: 100,
  pad: 22,
  gap: 14,
  sectionGap: 20,
  cardGap: 24,
  nav: "line",
  tabs: "line",
  home: "calm",
  card: "clean",
  cardRatio: "3 / 2",
  cardTitle: 19,
  cardPad: 16,
  filter: "side",
  filterMobile: "button",
  filterStyle: "box",
  hero: "below",
  heroRatio: "2 / 1",
  detail: "rail",
  heroScores: "yes",
  notes: "folded",
  ingredients: "table",
  ingredientSize: 15,
  steps: "line",
  stepSize: 15.5,
  heading: "plain",
  facts: "line",
  scores: "grid",
  catalog: "rows",
  catalogOpen: "yes",
  catalogIndex: "yes",
  cook: "calm",
  cookBar: "flow",
  cookSize: 25,
  lists: "line",
  button: "flat",
  chip: "text",
};

const cookbook: LayoutConfig = {
  imageRadius: 0,
  surfaceRadius: 0,
  controlRadius: 2,
  chipRadius: 0,
  page: "paper",
  surface: "none",
  shadow: 0,
  border: 0,
  rule: "solid",
  density: 115,
  pad: 24,
  gap: 18,
  sectionGap: 52,
  cardGap: 40,
  maxWidth: 1240,
  nav: "text",
  tabs: "text",
  home: "editorial",
  card: "photo",
  cardRatio: "4 / 5",
  cardFeature: "yes",
  cardTitle: 23,
  cardPad: 0,
  cardColsMobile: 2,
  filter: "drawer",
  filterMobile: "button",
  filterStyle: "text",
  hero: "side",
  heroRatio: "4 / 5",
  detail: "book",
  notes: "folded",
  ingredients: "free",
  ingredientSize: 16,
  steps: "numeral",
  stepSize: 18,
  stepFont: "serif",
  heading: "large",
  facts: "line",
  scores: "grid",
  catalog: "photos",
  catalogOpen: "yes",
  catalogIndex: "yes",
  cook: "book",
  cookBar: "flow",
  cookSize: 30,
  lists: "photos",
  button: "underline",
  chip: "text",
};

const fieldGuide: LayoutConfig = {
  imageRadius: 1,
  surfaceRadius: 2,
  controlRadius: 3,
  chipRadius: 2,
  page: "flat",
  surface: "none",
  shadow: 0,
  border: 0,
  rule: "solid",
  ruleColor: "strong",
  density: 100,
  pad: 18,
  gap: 14,
  sectionGap: 34,
  cardGap: 26,
  maxWidth: 1240,
  nav: "index",
  tabs: "index",
  home: "plate",
  card: "plate",
  cardRatio: "4 / 3",
  cardTitle: 19,
  cardSurface: "paper",
  filter: "side",
  filterMobile: "button",
  filterStyle: "box",
  hero: "plate",
  heroRatio: "3 / 2",
  detail: "three",
  jump: "yes",
  heroScores: "yes",
  notes: "folded",
  ingredients: "register",
  ingredientSize: 15,
  steps: "margin",
  stepSize: 16.5,
  stepFont: "serif",
  heading: "icon",
  facts: "register",
  scores: "list",
  catalog: "register",
  catalogOpen: "yes",
  catalogIndex: "yes",
  cook: "margin",
  cookBar: "flow",
  cookSize: 26,
  lists: "register",
  button: "outline",
  chip: "outline",
};

const compact: LayoutConfig = {
  imageRadius: 4,
  surfaceRadius: 6,
  controlRadius: 6,
  chipRadius: 4,
  page: "flat",
  surface: "none",
  shadow: 0,
  border: 0,
  rule: "solid",
  density: 75,
  pad: 14,
  gap: 8,
  sectionGap: 22,
  cardGap: 0,
  nav: "slim",
  tabs: "slim",
  home: "tool",
  card: "row",
  cardTitle: 16,
  cardThumb: 84,
  cardColsDesktop: 2,
  cardColsTablet: 1,
  cardColsMobile: 1,
  cardDesc: "no",
  filter: "drawer",
  filterMobile: "button",
  filterStyle: "tint",
  hero: "compact",
  detail: "book",
  actions: "bar",
  jump: "yes",
  heroScores: "yes",
  notes: "folded",
  ingredients: "tight",
  ingredientSize: 15,
  steps: "tight",
  stepSize: 15,
  heading: "small",
  facts: "tight",
  scores: "row",
  catalog: "tight",
  catalogOpen: "yes",
  catalogIndex: "yes",
  cook: "focus",
  cookBar: "bar",
  cookSize: 24,
  lists: "tight",
  button: "flat",
  chip: "text",
};

/** Tar hver komponentgruppe fra retningen den passer best i, med felles form og avstander fra Raffinert. */
const mix = (
  parts: Partial<Record<GroupId, LayoutConfig>>,
  change: LayoutConfig,
): LayoutConfig => ({
  ...GROUP_IDS.reduce(
    (config, group) => withGroupFrom(config, group, parts[group] ?? {}),
    {} as LayoutConfig,
  ),
  ...change,
});

const best = mix(
  {
    shape: refined,
    surface: fieldGuide,
    space: refined,
    nav: refined,
    home: cookbook,
    card: cookbook,
    filter: refined,
    recipe: cookbook,
    ingredients: fieldGuide,
    steps: cookbook,
    heading: fieldGuide,
    facts: fieldGuide,
    catalog: compact,
    cook: cookbook,
    lists: compact,
    controls: refined,
  },
  /* Vurderingene øverst, snarveier på mobil og knappene i matlagingen nær tommelen. */
  { heroScores: "yes", jump: "yes", cookBar: "bar" },
);

/** Repo-eiers tilbakemeldinger 29.12.2026: Raffinert, det beste fra dagens design, og stegene fra Kokebok. */
const own = mix(
  {
    ...Object.fromEntries(GROUP_IDS.map((group) => [group, refined])),
    nav: { mobileTop: "none" },
    steps: cookbook,
  },
  {
    homeTitle: "brand",
    filterMobile: "window",
    filterRail: "fit",
    avoid: "compact",
    hero: "above",
    heroRatio: "3 / 2",
    categories: "hide",
    matches: "card",
    pantry: "tight",
    cookBar: "bar",
  },
);

export const PRESETS: Record<PresetId, Preset> = {
  today: {
    mark: "I dag",
    label: "I dag",
    idea: "Designet som er ute nå. Bare til sammenligning.",
    config: {},
  },
  a: {
    mark: "A",
    label: "Raffinert",
    idea: "Samme oppbygging som i dag, med færre rammer, mindre runding og jevnere avstander.",
    config: refined,
  },
  b: {
    mark: "B",
    label: "Kokebok",
    idea: "Store bilder, åpne flater og oppskrifter satt opp som et oppslag i en kokebok.",
    config: cookbook,
  },
  c: {
    mark: "C",
    label: "Naturhåndbok",
    idea: "Et illustrert oppslagsverk: plansjer, tynne linjer, registre og ikon ved hver seksjon.",
    config: fieldGuide,
  },
  d: {
    mark: "D",
    label: "Kompakt",
    idea: "Mest mulig på skjermen: rader, tette lister og handlingene nær tommelen.",
    config: compact,
  },
  own: {
    mark: "Din blanding",
    label: "Din blanding",
    idea: "Raffinert med det du ville beholde fra i dag, og stegene fra Kokebok.",
    config: own,
  },
  best: {
    mark: "Første forslag",
    label: "Første forslag",
    idea: "Claudes blanding før tilbakemeldingene dine.",
    config: best,
  },
};

/** Et oppsett er en retning med egne endringer, eventuelt med et navn. */
export interface Setup {
  base: PresetId;
  name: string | null;
  config: LayoutConfig;
}

export const presetSetup = (base: PresetId): Setup => ({
  base,
  name: null,
  config: PRESETS[base].config,
});
export const presetName = (id: PresetId) => {
  const { mark, label } = PRESETS[id];
  return mark === label ? label : `${mark} ${label}`;
};
export const isChanged = ({ base, config }: Setup) => !isSameConfig(config, PRESETS[base].config);
export const setupName = (setup: Setup) =>
  setup.name ?? `${presetName(setup.base)}${isChanged(setup) ? ", endret" : ""}`;

/** Hvilken retning en gruppe er lik, eller `null` når den er justert for hånd. */
export function matchingPreset(
  config: LayoutConfig,
  group: GroupId,
  preferred: PresetId,
): PresetId | null {
  const order = [preferred, ...PRESET_IDS.filter((id) => id !== preferred)];
  return order.find((id) => isSameConfig(config, PRESETS[id].config, [group])) ?? null;
}

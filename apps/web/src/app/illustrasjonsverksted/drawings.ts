import type { Tone } from "./colors";

/* Retningene, motivene og selve tegningene. Tegningene lages av design/illustrasjonsverksted/bygg.mjs. */

export const FAMILY_IDS = ["a", "b", "c", "d"] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];

interface Family {
  mark: string;
  label: string;
  idea: string;
  palette: "natur" | "dempet";
  /** Om streken finnes i en tynnere utgave. */
  thin: boolean;
  /** Om årstidene er tegnet i denne retningen. */
  seasons: boolean;
}
export const FAMILIES: Record<FamilyId, Family> = {
  a: {
    mark: "A",
    label: "Naturhåndbok",
    idea: "Ikonene tegnet videre: mørkt omriss som er tykkest i skyggen, og de samme varme fargene.",
    palette: "natur",
    thin: true,
    seasons: true,
  },
  b: {
    mark: "B",
    label: "Botanisk",
    idea: "Tynn pennestrek, skravering og vasket farge, som plansjene i en gammel plantebok.",
    palette: "dempet",
    thin: false,
    seasons: false,
  },
  c: {
    mark: "C",
    label: "Skandinavisk retro",
    idea: "Nesten uten strek. Store, flate farger som ligger litt over hverandre, som et silketrykk fra 60-tallet.",
    palette: "natur",
    thin: true,
    seasons: false,
  },
  d: {
    mark: "D",
    label: "Naturhåndbok i trykk",
    idea: "Tegningene fra A, trykket som C: flate farger, og strek bare der det er skygge.",
    palette: "natur",
    thin: true,
    seasons: true,
  },
};

const SITUATION_MOTIFS = {
  bagEmpty: { label: "Tom handleliste", file: "tom-handleliste" },
  book: { label: "Ingen favoritter", file: "ingen-favoritter" },
  noResults: { label: "Ingen søkeresultater", file: "ingen-treff" },
  calendar: { label: "Tom måltidskalender", file: "tom-kalender" },
  fridge: { label: "Hva kan jeg lage?", file: "hva-kan-jeg-lage" },
  pot: { label: "Fullført matlaging", file: "ferdig-matlaging" },
  bagFull: { label: "Alle varer er handlet", file: "alt-er-handlet" },
  brokenEgg: { label: "Feilside", file: "feilside" },
  unplugged: { label: "Uten nett", file: "uten-nett" },
};
const SEASON_MOTIFS = {
  spring: { label: "Vår", file: "var" },
  summer: { label: "Sommer", file: "sommer" },
  autumn: { label: "Høst", file: "host" },
  winter: { label: "Vinter", file: "vinter" },
  springWide: { label: "Vår, bred", file: "var-bred" },
  summerWide: { label: "Sommer, bred", file: "sommer-bred" },
  autumnWide: { label: "Høst, bred", file: "host-bred" },
  winterWide: { label: "Vinter, bred", file: "vinter-bred" },
};
export type MotifId = keyof typeof SITUATION_MOTIFS | keyof typeof SEASON_MOTIFS;
export const MOTIFS: Record<MotifId, { label: string; file: string }> = {
  ...SITUATION_MOTIFS,
  ...SEASON_MOTIFS,
};
export const MAIN_MOTIFS = Object.keys(SITUATION_MOTIFS) as MotifId[];
export const SEASONS = Object.keys(SEASON_MOTIFS) as MotifId[];
export const MOTIF_IDS = [...MAIN_MOTIFS, ...SEASONS] as [MotifId, ...MotifId[]];
export const isSeason = (motif: MotifId) => motif in SEASON_MOTIFS;
export const isWide = (motif: MotifId) => motif.endsWith("Wide");
/** Bredden i forhold til høyden. */
export const ratioOf = (motif: MotifId) => (isWide(motif) ? 4 : 4 / 3);

/** Årstidene finnes bare i noen retninger. Ellers vises den i den anbefalte retningen. */
export const familyWith = (family: FamilyId, motif: MotifId): FamilyId =>
  isSeason(motif) && !FAMILIES[family].seasons ? "d" : family;
export const motifsIn = (family: FamilyId): MotifId[] =>
  FAMILIES[family].seasons ? [...MOTIF_IDS] : MAIN_MOTIFS;

export interface Layer {
  tone: Tone;
  d: string;
  /** Samme form med tynnere strek. */
  thin?: string;
  /** Lag som beveger seg sammen. */
  group?: string;
  /** Borte i den forenklede utgaven. */
  detail?: boolean;
  opacity?: number;
}
export interface Drawing {
  viewBox: string;
  layers: Layer[];
}

type Drawings = Partial<Record<MotifId, Drawing>>;
type Module = Promise<{ default: unknown }>;
/** Hentes først når de skal vises, så siden åpner raskt. */
const SOURCES: Record<string, () => Module> = {
  a: () => import("./data/a.generated.json"),
  b: () => import("./data/b.generated.json"),
  c: () => import("./data/c.generated.json"),
  d: () => import("./data/d.generated.json"),
  "a-sesong": () => import("./data/a-sesong.generated.json"),
  "d-sesong": () => import("./data/d-sesong.generated.json"),
};
const loaded = new Map<string, Drawings>();
const sourceOf = (family: FamilyId, motif: MotifId) =>
  isSeason(motif) ? `${family}-sesong` : family;

/** Tegningen hvis den alt er hentet. */
export const readyDrawing = (family: FamilyId, motif: MotifId): Drawing | undefined =>
  loaded.get(sourceOf(family, motif))?.[motif];

export async function loadDrawing(family: FamilyId, motif: MotifId): Promise<Drawing | undefined> {
  const source = sourceOf(family, motif);
  if (!loaded.has(source)) loaded.set(source, (await SOURCES[source]!()).default as Drawings);
  return readyDrawing(family, motif);
}

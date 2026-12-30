import type { ClayId } from "./engine/clay";
import type { FilmId } from "./engine/film";
import type { PaperId } from "./engine/paper";
import type { ParamKey, Params } from "./engine/params";
import type { StoneId } from "./engine/stone";
import type { Rgb } from "./engine/surface";

/* Alle materialene: navn, forklaring, grunnfarger og hva som kan justeres. Et nytt materiale legges til her og i motoren,
   så får det prøve, brytere og beskrivelse av seg selv. */

interface Material {
  label: string;
  idea: string;
  /** Hvor mange fargenivåer lyset fra siden utgjør på relieffet. */
  relief: number;
  /** De viktigste bryterne, og resten. */
  main: readonly ParamKey[];
  fine: readonly ParamKey[];
  /** Verdier som avviker fra standarden for dette materialet. */
  own?: Partial<Params>;
}
interface Colored extends Material {
  light: Rgb;
  dark: Rgb;
}
export interface Clay extends Material {
  /** Glasuren på hovedknappen, den tynne glasuren på det som er valgt, og leiren uten glasur. */
  light: { glaze: Rgb; chosen: Rgb; raw: Rgb };
  dark: { glaze: Rgb; chosen: Rgb; raw: Rgb };
  /** Hvor mye lys glasuren kaster tilbake, og hvor samlet refleksen er. 0 er helt matt. */
  shine: number;
  tightness: number;
}

export const STONE: Record<StoneId, Colored> = {
  kalkstein: {
    label: "Kalkstein",
    idea: "Tett og matt, med ørsmå porer og bleke spor av skjell. Den roligste av steinene, og nærmest fargen appen har i dag.",
    light: [241, 237, 226],
    dark: [44, 43, 39],
    relief: 5,
    main: ["strength", "scale", "relief"],
    fine: ["particles", "clouds", "cloudSize", "seed"],
  },
  sandstein: {
    label: "Sandstein",
    idea: "Runde sandkorn i flere varme toner, tett i tett. Overflaten er tørr og litt ru, med en svak anelse av lag.",
    light: [239, 231, 215],
    dark: [48, 43, 37],
    relief: 6,
    main: ["strength", "scale", "relief"],
    fine: ["particles", "clouds", "cloudSize", "seed"],
  },
  granitt: {
    label: "Granitt",
    idea: "Lys feltspat og grå kvarts som griper i hverandre, med spredte flak av mørk glimmer. Kjølig og nordisk.",
    light: [235, 233, 227],
    dark: [41, 43, 43],
    relief: 3,
    main: ["strength", "scale", "particles"],
    fine: ["relief", "clouds", "cloudSize", "seed"],
  },
  kleberstein: {
    label: "Kleberstein",
    idea: "Myk, grågrønn stein med rolige skyer og tynne nåler av talk. Kommer best til sin rett i mørk modus.",
    light: [229, 231, 224],
    dark: [34, 40, 37],
    relief: 4,
    main: ["strength", "scale", "particles"],
    fine: ["relief", "clouds", "cloudSize", "seed"],
  },
};

export const PAPER: Record<PaperId, Colored> = {
  naturpapir: {
    label: "Ubleket naturpapir",
    idea: "Korte trefibre på kryss og tvers, noen lyse og noen mørke, med en og annen barkflis. Varmt uten å være gult.",
    light: [251, 247, 236],
    dark: [51, 53, 49],
    relief: 4,
    main: ["strength", "fibres", "scale"],
    fine: ["relief", "fibreLength", "flecks", "clouds", "seed"],
  },
  bomull: {
    label: "Bomullspapir",
    idea: "Tett og filtet, uten synlige fibre. Du ser bare en myk, ujevn overflate i lyset fra siden.",
    light: [253, 251, 245],
    dark: [51, 53, 50],
    relief: 5,
    main: ["strength", "relief", "scale"],
    fine: ["clouds", "seed"],
  },
  washi: {
    label: "Washi",
    idea: "Japansk papir med lange, silkeaktige barkfibre som ligger over hverandre. De lyse fibrene synes før de mørke.",
    light: [252, 249, 239],
    dark: [51, 51, 48],
    relief: 5,
    main: ["strength", "fibres", "fibreLength"],
    fine: ["scale", "relief", "flecks", "clouds", "seed"],
  },
  kunstnerpapir: {
    label: "Kunstnerpapir",
    idea: "Kaldpresset akvarellpapir med grunne groper etter filten. Tydeligst relieff av papirene.",
    light: [253, 250, 243],
    dark: [49, 51, 48],
    relief: 6,
    main: ["strength", "relief", "scale"],
    fine: ["clouds", "seed"],
  },
};

export const CLAY: Record<ClayId, Clay> = {
  steingods: {
    label: "Uglasert steingods",
    idea: "Tørr, sandet leire med porer og små lyse korn, farget i massen. Ingen blank refleks. Lyset legger seg bare mykt over den.",
    light: { glaze: [56, 103, 88], chosen: [213, 226, 214], raw: [228, 220, 204] },
    dark: { glaze: [59, 111, 94], chosen: [47, 74, 64], raw: [68, 68, 61] },
    shine: 0.3,
    tightness: 0.5,
    relief: 7,
    main: ["strength", "relief", "gloss"],
    fine: ["scale", "particles", "uneven", "rim", "seed"],
  },
  silkematt: {
    label: "Silkematt glasur",
    idea: "Jevn og myk som et eggeskall. Lyset brer seg over flaten uten å bli blankt.",
    light: { glaze: [47, 102, 86], chosen: [217, 233, 224], raw: [232, 226, 213] },
    dark: { glaze: [54, 112, 94], chosen: [43, 73, 63], raw: [66, 71, 65] },
    shine: 0.75,
    tightness: 0.9,
    relief: 4,
    main: ["strength", "gloss", "rim"],
    fine: ["focus", "uneven", "scale", "particles", "relief", "seed"],
  },
  spettet: {
    label: "Spettet glasur",
    idea: "Jern i leiren smelter gjennom glasuren og lager brune prikker i ulik størrelse. Den mest håndlagde av dem.",
    light: { glaze: [51, 101, 86], chosen: [217, 230, 218], raw: [230, 222, 207] },
    dark: { glaze: [56, 111, 94], chosen: [46, 73, 63], raw: [67, 69, 62] },
    shine: 0.7,
    tightness: 1,
    relief: 4,
    main: ["strength", "particles", "gloss"],
    fine: ["scale", "rim", "focus", "uneven", "relief", "seed"],
  },
  dyp: {
    label: "Dyp glasur",
    idea: "Tykk og gjennomskinnelig, i en dyp sjøgrønn. Fargen samler seg i skyer, og kanten blir lysere der glasuren er tynn.",
    light: { glaze: [28, 86, 80], chosen: [203, 226, 217], raw: [226, 223, 213] },
    dark: { glaze: [34, 103, 94], chosen: [35, 74, 68], raw: [63, 70, 66] },
    shine: 1.25,
    tightness: 1.7,
    relief: 4,
    main: ["strength", "gloss", "focus"],
    fine: ["rim", "uneven", "scale", "particles", "seed"],
  },
};

export const FILM: Record<FilmId, Material> = {
  finkornet: {
    label: "Finkornet film",
    idea: "Små, jevne korn, som en lys negativfilm. Synes først når du ser nøye etter.",
    relief: 0,
    main: ["strength", "scale", "tonal"],
    fine: ["clump", "protect", "seed"],
    own: { scale: 0.42, clump: 0.1, tonal: 0 },
  },
  fargefilm: {
    label: "Fargefilm",
    idea: "Tre fargelag med hvert sitt korn, så flatene får små svingninger i farge og ikke bare i lyshet. Varmt og levende.",
    relief: 0,
    main: ["strength", "scale", "chroma"],
    fine: ["tonal", "clump", "protect", "seed"],
    own: { scale: 0.55, clump: 0.3, tonal: -0.3, chroma: 0.65 },
  },
  solv: {
    label: "Sølvkorn",
    idea: "Større korn som klumper seg, som i svart-hvitt-film med høy følsomhet. Mest i de mørke flatene.",
    relief: 0,
    main: ["strength", "scale", "clump"],
    fine: ["tonal", "protect", "seed"],
    own: { scale: 0.75, clump: 0.6, tonal: -0.6, protect: 0.8 },
  },
};

export const FAMILIES = {
  stone: {
    label: "Naturstein",
    short: "Stein",
    place: "Bakgrunner",
    materials: STONE,
    toneLabel: "Steinens egen farge",
  },
  paper: {
    label: "Naturpapir",
    short: "Papir",
    place: "Kort og innholdsflater",
    materials: PAPER,
    toneLabel: "Papirets egen farge",
  },
  clay: {
    label: "Keramikk",
    short: "Keramikk",
    place: "Knapper og valg",
    materials: CLAY,
    toneLabel: "Glasurens egen farge",
  },
  film: {
    label: "Filmkorn",
    short: "Korn",
    place: "Illustrasjoner",
    materials: FILM,
    toneLabel: null,
  },
} as const;
export type FamilyId = keyof typeof FAMILIES;
export const FAMILY_IDS = Object.keys(FAMILIES) as FamilyId[];
export type MaterialId = StoneId | PaperId | ClayId | FilmId;

export const materialsIn = (family: FamilyId) =>
  Object.entries(FAMILIES[family].materials) as [MaterialId, Material][];
export const materialOf = (id: MaterialId): Material =>
  FAMILY_IDS.flatMap(materialsIn).find(([own]) => own === id)![1];

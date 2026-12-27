/* Skriftene i verkstedet. Filene ligger ved siden av (SIL Open Font License, se fonts/OFL.txt) og lastes bare her. */

export const FONT_IDS = [
  "quicksand",
  "fraunces",
  "literata",
  "lora",
  "alegreya",
  "dm-sans",
  "source-sans-3",
  "alegreya-sans",
  "schibsted-grotesk",
  "ibm-plex-mono",
] as const;
export type FontId = (typeof FONT_IDS)[number];

export interface FontInfo {
  label: string;
  /** Skriftfamilien i CSS. Eget navn, så den aldri forveksles med skriften appen selv laster. */
  family: string;
  fallback: string;
  weights: readonly [min: number, max: number];
  /** Optisk størrelse: nettleseren velger selv ut fra tekststørrelsen når ingenting er valgt. */
  opticalSize?: readonly [min: number, max: number];
  /** Fraunces: mykere hjørner (SOFT) og de skjeve formene (WONK). */
  softness?: boolean;
  wonky?: boolean;
  /** Har både jevnhøye og gammeldagse siffer. */
  digitStyles?: boolean;
}

const SERIF = "Georgia, serif";
const SANS = "system-ui, sans-serif";

export const FONTS: Record<FontId, FontInfo> = {
  quicksand: { label: "Quicksand", family: "V Quicksand", fallback: SANS, weights: [300, 700] },
  fraunces: {
    label: "Fraunces",
    family: "V Fraunces",
    fallback: SERIF,
    weights: [100, 900],
    opticalSize: [9, 144],
    softness: true,
    wonky: true,
  },
  literata: {
    label: "Literata",
    family: "V Literata",
    fallback: SERIF,
    weights: [200, 900],
    opticalSize: [7, 72],
    digitStyles: true,
  },
  lora: { label: "Lora", family: "V Lora", fallback: SERIF, weights: [400, 700] },
  alegreya: {
    label: "Alegreya",
    family: "V Alegreya",
    fallback: SERIF,
    weights: [400, 900],
    digitStyles: true,
  },
  "dm-sans": {
    label: "DM Sans",
    family: "V DM Sans",
    fallback: SANS,
    weights: [100, 1000],
    opticalSize: [9, 40],
  },
  "source-sans-3": {
    label: "Source Sans 3",
    family: "V Source Sans",
    fallback: SANS,
    weights: [200, 900],
  },
  "alegreya-sans": {
    label: "Alegreya Sans",
    family: "V Alegreya Sans",
    fallback: SANS,
    weights: [400, 800],
    digitStyles: true,
  },
  "schibsted-grotesk": {
    label: "Schibsted Grotesk",
    family: "V Schibsted Grotesk",
    fallback: SANS,
    weights: [400, 900],
  },
  "ibm-plex-mono": {
    label: "IBM Plex Mono",
    family: "V Plex Mono",
    fallback: "ui-monospace, monospace",
    weights: [400, 600],
  },
};

interface FontFile {
  font: FontId;
  url: URL;
  weight?: string;
  italic?: boolean;
}

/** Adressene må stå skrevet ut, ellers finner ikke byggeverktøyet filene. */
const fontFiles = (): FontFile[] => [
  { font: "quicksand", url: new URL("./fonts/quicksand.woff2", import.meta.url) },
  { font: "fraunces", url: new URL("./fonts/fraunces.woff2", import.meta.url) },
  { font: "literata", url: new URL("./fonts/literata.woff2", import.meta.url) },
  { font: "lora", url: new URL("./fonts/lora.woff2", import.meta.url) },
  { font: "alegreya", url: new URL("./fonts/alegreya.woff2", import.meta.url) },
  { font: "dm-sans", url: new URL("./fonts/dm-sans.woff2", import.meta.url) },
  { font: "dm-sans", italic: true, url: new URL("./fonts/dm-sans-italic.woff2", import.meta.url) },
  { font: "source-sans-3", url: new URL("./fonts/source-sans-3.woff2", import.meta.url) },
  {
    font: "source-sans-3",
    italic: true,
    url: new URL("./fonts/source-sans-3-italic.woff2", import.meta.url),
  },
  {
    font: "alegreya-sans",
    weight: "400",
    url: new URL("./fonts/alegreya-sans-400.woff2", import.meta.url),
  },
  {
    font: "alegreya-sans",
    weight: "500",
    url: new URL("./fonts/alegreya-sans-500.woff2", import.meta.url),
  },
  {
    font: "alegreya-sans",
    weight: "700",
    url: new URL("./fonts/alegreya-sans-700.woff2", import.meta.url),
  },
  {
    font: "alegreya-sans",
    weight: "800",
    url: new URL("./fonts/alegreya-sans-800.woff2", import.meta.url),
  },
  {
    font: "alegreya-sans",
    weight: "500",
    italic: true,
    url: new URL("./fonts/alegreya-sans-italic.woff2", import.meta.url),
  },
  { font: "schibsted-grotesk", url: new URL("./fonts/schibsted-grotesk.woff2", import.meta.url) },
  {
    font: "schibsted-grotesk",
    italic: true,
    url: new URL("./fonts/schibsted-grotesk-italic.woff2", import.meta.url),
  },
  {
    font: "ibm-plex-mono",
    weight: "400",
    url: new URL("./fonts/ibm-plex-mono-400.woff2", import.meta.url),
  },
  {
    font: "ibm-plex-mono",
    weight: "500",
    url: new URL("./fonts/ibm-plex-mono-500.woff2", import.meta.url),
  },
  {
    font: "ibm-plex-mono",
    weight: "600",
    url: new URL("./fonts/ibm-plex-mono-600.woff2", import.meta.url),
  },
];

/** `@font-face`-reglene. Bare i nettleseren: filadressene finnes ikke når siden lages på serveren. */
export function fontFaceCss(): string {
  return fontFiles()
    .map(({ font, url, weight, italic }) => {
      const info = FONTS[font];
      return `@font-face{font-family:"${info.family}";src:url("${url.href}") format("woff2");font-weight:${
        weight ?? info.weights.join(" ")
      };font-style:${italic ? "italic" : "normal"};font-display:swap}`;
    })
    .join("\n");
}

export function fontStack(font: FontId): string {
  const info = FONTS[font];
  return `"${info.family}", ${info.fallback}`;
}

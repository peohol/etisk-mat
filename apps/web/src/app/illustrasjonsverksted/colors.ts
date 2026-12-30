import colors from "./data/colors.generated.json";

/* Fargene i tegningene. Alt regnes ut her, så en tegning som lastes ned, er lik den på skjermen. */

type Colors = typeof colors;
export type PaletteId = keyof Colors;
export type Tone = keyof Colors["natur"]["tones"];
export type Tones = Record<Tone, string>;

export const PALETTE_IDS = Object.keys(colors) as [PaletteId, ...PaletteId[]];
export const PALETTES: Record<PaletteId, { label: string; tones: Tones }> = colors;

export const RANGES = {
  full: "Alle fargene",
  reduced: "To farger",
  mono: "Én farge",
} as const;
export type ColorRange = keyof typeof RANGES;

type Rgb = readonly [number, number, number];
const parse = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const format = (rgb: Rgb) =>
  `#${rgb
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** Hvor lys en farge ser ut, fra 0 til 1. */
export const lightness = (hex: string) => {
  const [r, g, b] = parse(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

const NEUTRAL: ReadonlySet<Tone> = new Set(["ink", "paper", "sand"]);
const WARM: ReadonlySet<Tone> = new Set([
  "rodbete",
  "rodbete2",
  "plomme",
  "molte",
  "molte2",
  "leire",
  "kantarell",
  "kantarell2",
]);
/** De to fargene i den reduserte utgaven, fra mørk til lys. */
const TWO = {
  cool: [parse("#2f6656"), parse("#d5e2d2")],
  warm: [parse("#a84f33"), parse("#f1d3ab")],
} as const;

/** Fordeler lysheten i paletten på hele skalaen, så flatene fortsatt skiller seg fra hverandre. */
const spread = (hex: string) => Math.min(1, Math.max(0, (lightness(hex) - 0.32) / 0.5));

function ranged(tone: Tone, hex: string, tones: Tones, range: ColorRange): Rgb {
  if (range === "full" || NEUTRAL.has(tone)) return parse(hex);
  if (range === "mono") {
    return mix(parse(tones.ink), parse(tones.paper), 0.28 + 0.5 * spread(hex));
  }
  const [dark, light] = TWO[WARM.has(tone) ? "warm" : "cool"];
  return mix(dark, light, spread(hex));
}

function saturate(rgb: Rgb, percent: number): Rgb {
  const gray = lightness(format(rgb)) * 255;
  return mix([gray, gray, gray], rgb, percent / 100);
}

export interface ColorChoice {
  palette: PaletteId;
  range: ColorRange;
  /** 100 er fargene slik de er tegnet. */
  saturation: number;
}
export function resolveTones({ palette, range, saturation }: ColorChoice): Tones {
  const { tones } = PALETTES[palette];
  return Object.fromEntries(
    Object.entries(tones).map(([tone, hex]) => {
      const rgb = ranged(tone as Tone, hex, tones, range);
      return [tone, format(tone === "ink" ? rgb : saturate(rgb, saturation))];
    }),
  ) as Tones;
}

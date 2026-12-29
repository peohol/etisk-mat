import { BAND_COLORS, type ScoreState } from "@etisk-mat/ui";
import type { ColorDesign } from "../settings";

/* Skårfargene. Fargen følger den samme verdien og de samme nivåene som i dag. Bare tonene er forskjellige. */

type Stops = readonly [low: string, middle: string, high: string];

export const PALETTES = {
  today: {
    label: "I dag",
    stops: [BAND_COLORS.low.solid, BAND_COLORS.mid.solid, BAND_COLORS.high.solid],
  },
  deep: { label: "I dag, dypere", stops: ["#b4553a", "#b88a2c", "#4a7f5f"] },
  sea: { label: "Leire til sjø", stops: ["#b9583b", "#c0a566", "#2f6c8c"] },
  fjord: { label: "Én farge, lys til mørk", stops: ["#b5cbbb", "#76a28b", "#2a5c4d"] },
  ink: { label: "Uten farger", stops: ["#4f5d54", "#4f5d54", "#4f5d54"] },
} as const satisfies Record<string, { label: string; stops: Stops }>;
export type Palette = keyof typeof PALETTES;

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const toHex = (rgb: Rgb) =>
  `#${rgb
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
export const mix = (from: string, to: string, share: number): string => {
  const [a, b] = [toRgb(from), toRgb(to)];
  return toHex(a.map((channel, index) => channel + (b[index]! - channel) * share) as Rgb);
};

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const INK = "#16231e";
const PAPER = "#fffdf7";
/** Den mørkeste flaten skårene står på. Er teksten lesbar der, er den lesbar på papir også. */
const PAGE = "#f4f1e8";
const TEXT_CONTRAST = 4.6;

/** Samme tone, mørk nok til tekst. */
function readable(hex: string): string {
  for (let share = 0; share < 1; share += 0.05) {
    const candidate = mix(hex, INK, share);
    if (contrast(candidate, PAGE) >= TEXT_CONTRAST) return candidate;
  }
  return INK;
}

function saturate(hex: string, percent: number): string {
  const rgb = toRgb(hex);
  const gray = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  return toHex(rgb.map((channel) => gray + (channel - gray) * (percent / 100)) as Rgb);
}

export interface ScoreColors {
  /** Til grafikk. */
  solid: string;
  /** Til tall og ord. */
  ink: string;
  /** Til en rolig flate bak. */
  soft: string;
}

const colorsFrom = (solid: string): ScoreColors => ({
  solid,
  ink: readable(solid),
  soft: mix(solid, PAPER, 0.78),
});
/** Uten skår, eller med en foreløpig, brukes ingen skårfarge. Da ville fargen lovet mer enn vi vet. */
const NEUTRAL = colorsFrom("#8f8773");

/** Fargen for en verdi på skalaen. */
export function colorsAt(
  value: number,
  band: ScoreState["band"],
  design: ColorDesign,
): ScoreColors {
  const [low, middle, high] = PALETTES[design.palette].stops;
  const solid =
    design.steps === "bands"
      ? band === "high"
        ? high
        : band === "mid"
          ? middle
          : low
      : value < 50
        ? mix(low, middle, value / 50)
        : mix(middle, high, (value - 50) / 50);
  return colorsFrom(saturate(solid, design.saturation));
}

export const scoreColors = (state: ScoreState, design: ColorDesign): ScoreColors =>
  state.kind === "scored" && state.value !== undefined
    ? colorsAt(state.value, state.band, design)
    : NEUTRAL;

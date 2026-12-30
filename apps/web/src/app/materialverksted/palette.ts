import type { Rgb } from "./engine/surface";

/* Appens farger i dag, og et prøveforslag til mørk modus. Appen har ingen mørk modus. Forslaget finnes bare her, så
   materialene kan ses i mørket også. */

export const rgb = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
};
export const css = (color: Rgb): string =>
  `rgb(${color.map((value) => Math.round(value)).join(" ")})`;
export const clamp = (value: number, low = 0, high = 255) => Math.min(high, Math.max(low, value));
export const mix = (from: Rgb, to: Rgb, share: number): Rgb =>
  from.map((value, i) => value + (to[i]! - value) * share) as unknown as Rgb;
/** Flytter en farge like langt som en annen farge er flyttet, så tonene holder avstanden til hverandre. */
export const follow = (color: Rgb, from: Rgb, to: Rgb): Rgb =>
  color.map((value, i) => clamp(value + to[i]! - from[i]!)) as unknown as Rgb;

const LIGHT = {
  bg: "#f4f1e8",
  surface: "#fffdf7",
  "surface-2": "#f7f4ea",
  "surface-sunken": "#e8e3d6",
  ink: "#16231e",
  "ink-2": "#4f5d54",
  "ink-3": "#607066",
  line: "#d8d2c3",
  "line-strong": "#c7beaa",
  accent: "#2f6656",
  "accent-ink": "#20493d",
  "accent-soft": "#dcebe3",
  title: "#c26b4d",
  data: "#315f7a",
  "data-ink": "#254b62",
  "data-soft": "#dfebf1",
  "warn-ink": "#6f5317",
  "warn-soft": "#f2e6c9",
  good: "#3e6b4d",
  "good-soft": "#ddebe0",
  danger: "#8b343a",
  "danger-soft": "#f0dfe1",
} as const;
export type Token = keyof typeof LIGHT;

const DARK: Record<Token, string> = {
  bg: "#222825",
  surface: "#323733",
  "surface-2": "#2c312e",
  "surface-sunken": "#414843",
  ink: "#f1ede2",
  "ink-2": "#c6ccc3",
  "ink-3": "#aab4ab",
  line: "#4b534d",
  "line-strong": "#6a746c",
  accent: "#3d7a67",
  "accent-ink": "#acd8c6",
  "accent-soft": "#2b493f",
  title: "#e6a184",
  data: "#83b3cf",
  "data-ink": "#acd1e5",
  "data-soft": "#263e4b",
  "warn-ink": "#e8cb8c",
  "warn-soft": "#483d23",
  good: "#94c7a5",
  "good-soft": "#2b4635",
  danger: "#eaa3a8",
  "danger-soft": "#4d2c30",
};

const parse = (source: Record<Token, string>) =>
  Object.fromEntries(Object.entries(source).map(([name, hex]) => [name, rgb(hex)])) as Record<
    Token,
    Rgb
  >;
export const TOKENS = { light: parse(LIGHT), dark: parse(DARK) } as const;
export type Mode = keyof typeof TOKENS;
/** Fargen på strekene i ikonene. De er tegnet i samme fil, og må byttes for å synes i mørket. */
export const ICON_INK = { drawn: "#24352D", dark: "#ece7da" } as const;

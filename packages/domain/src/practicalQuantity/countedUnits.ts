/** Flertall av det som telles. Ord som er like i entall og flertall («fedd», «blad», «brød»), står ikke her. */
const PLURALS: Readonly<Record<string, string>> = {
  bit: "biter",
  boks: "bokser",
  bukett: "buketter",
  bunt: "bunter",
  båt: "båter",
  eske: "esker",
  filet: "fileter",
  flaske: "flasker",
  hode: "hoder",
  kartong: "kartonger",
  kurv: "kurver",
  kvist: "kvister",
  pakke: "pakker",
  pose: "poser",
  skive: "skiver",
  stang: "stenger",
  stilk: "stilker",
  tråd: "tråder",
  tube: "tuber",
};

/** Det som vanligvis telles i en oppskrift, i entall. */
export const COUNTED_UNITS: readonly string[] = [...Object.keys(PLURALS), "blad", "fedd"];

/** Enheten bøyd etter antallet: «1 boks», «3 bokser». */
export function countedUnitText(unit: string, quantity: number): string;
export function countedUnitText(unit: string | undefined, quantity: number): string | undefined;
export function countedUnitText(unit: string | undefined, quantity: number): string | undefined {
  return unit !== undefined && quantity > 1 ? (PLURALS[unit] ?? unit) : unit;
}

const SINGULARS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PLURALS).map(([singular, plural]) => [plural, singular]),
);

/** Enheten i entall: «skiver» er «skive». */
export const countedUnitOf = (word: string | undefined): string | undefined => {
  const lower = word?.toLowerCase();
  return lower === undefined ? undefined : (SINGULARS[lower] ?? lower);
};

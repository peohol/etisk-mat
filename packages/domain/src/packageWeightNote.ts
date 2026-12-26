import type { RecipeIngredient } from "./recipe";

/**
 * Notatet på en linje som har fått vekten av en vanlig norsk pakke (ADR 0184 pkt. 12). Vekten regnes ut i
 * `packageWeight`; her står bare hvordan linjen merkes, så den kan kjennes igjen.
 */

/** Beholdere en vare selges i. «Glass» er ikke med: det kan like gjerne være et drikkeglass. */
const PACKAGE_UNITS: ReadonlySet<string> = new Set([
  "pakke",
  "boks",
  "pose",
  "kartong",
  "beger",
  "flaske",
  "tube",
]);

export const isPackageUnit = (countedUnit: string | null | undefined): countedUnit is string =>
  typeof countedUnit === "string" && PACKAGE_UNITS.has(countedUnit);

/** Hva vekten gjelder: hele innholdet, avrent vekt, eller bare det som spises av en hel vare. */
export type PackageWeightKind = "contents" | "drained" | "edible";

const KIND_SUFFIX: Record<PackageWeightKind, string> = {
  contents: "",
  drained: " avrent",
  edible: " spiselig vekt",
};

const packageNoteStart = (countedUnit: string, grams: number): string =>
  `vanlig norsk ${countedUnit}, ${grams} g`;

/** Notatet leseren ser på linjen («vanlig norsk pakke, 450 g»), foran notatet linjen hadde. */
export function packageWeightNote(
  countedUnit: string,
  weight: { grams: number; kind: PackageWeightKind },
  existingNote: string | null | undefined,
): string {
  const own = `${packageNoteStart(countedUnit, weight.grams)}${KIND_SUFFIX[weight.kind]}`;
  return existingNote ? `${own}; ${existingNote}` : own;
}

/** Er linjens vekt satt som en vanlig norsk pakke? Da sier notatet det, med samme vekt per pakke. */
export function hasPackageWeightNote(line: RecipeIngredient): boolean {
  const { countedUnit, canonicalQuantity, canonicalUnit, displayQuantity, note } = line;
  if (!isPackageUnit(countedUnit) || canonicalUnit !== "g" || !canonicalQuantity) return false;
  if (!displayQuantity || !note) return false;
  const start = packageNoteStart(countedUnit, Math.round(canonicalQuantity / displayQuantity));
  return note.startsWith(start);
}

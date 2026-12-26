import { ediblePriceFactor } from "./ediblePrice";
import type { PriceObservation } from "./priceSnapshot";
import { lookupUnit } from "./quantityNotation";
import type { RecipeIngredient } from "./recipe";

/**
 * Vekten av «1 pakke» når kilden ikke oppgir den (ADR 0184 pkt. 12, issue #582): vekten av en vanlig norsk
 * pakke, hentet fra butikkvaren prisen er regnet ut fra. Tallet kommer alltid fra varen, aldri fra en
 * agent, og bare når en avgjort regel gir lov (`package_weight`).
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

/** Hvorfor butikkvaren ikke gir en vekt å regne med. */
export type PackageWeightGap =
  /** Ingrediensen har ingen butikkpris, så det finnes ingen vare å hente vekten fra. */
  | "missing_price"
  /** Varen selges i volum, og ingrediensen har ingen kildebelagt tetthet. */
  | "missing_density"
  /** Varen selges i stykk, så pakken har ingen vekt. */
  | "sold_by_piece"
  /** Varen er en flerpakning, og vi vet ikke hvor mye det er i hver beholder. */
  | "multipack"
  /** Deler av varen spises kanskje ikke, og andelen er ukjent. */
  | "unknown_edible_share";

export type PackageWeight =
  { ok: true; grams: number; kind: PackageWeightKind } | { ok: false; reason: PackageWeightGap };

/** Hva vekten gjelder: hele innholdet, avrent vekt, eller bare det som spises av en hel vare. */
export type PackageWeightKind = "contents" | "drained" | "edible";

/** Det av prisobservasjonen vekten regnes ut fra. */
export type PackageItem = Pick<
  PriceObservation,
  "productName" | "packageWeight" | "packageUnit" | "weightSource" | "basis" | "itemForm"
>;

/** «Maiskorn 3x198g»: antall beholdere og størrelsen på hver. */
const MULTIPACK =
  /(?<![\d.,])(\d+)\s*(?:stk\.?)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(\p{L}+)|(?<!\p{L})\d+\s*-?\s*pk(?!\p{L})/iu;

/**
 * Andelen av varens vekt som er i én beholder. For en flerpakning er prisens vekt summen av alle, så
 * «1 boks» er bare én av dem. «1 pakke» kan være hele flerpakningen, og da er svaret ukjent (`null`).
 */
function shareOfItem(item: PackageItem, countedUnit: string, totalCanonical: number) {
  const multipack = MULTIPACK.exec(item.productName);
  if (!multipack) return 1;
  const count = Number(multipack[1]);
  const size = Number(multipack[2]?.replace(",", "."));
  const unit = lookupUnit(multipack[3] ?? "");
  if (countedUnit === "pakke" || !unit || !(count > 0)) return null;
  const drained = item.weightSource === "drained" || item.weightSource === "drained_estimated";
  const isTotal = Math.abs(totalCanonical - count * size * unit.factor) <= totalCanonical * 0.02;
  return drained || isTotal ? 1 / count : null;
}

/** Spiselig vekt av én beholder (`countedUnit`) av butikkvaren, i hele gram. Ren funksjon. */
export function packageWeight(
  observation: PackageItem | undefined,
  countedUnit: string,
  facts: { densityGramPerMl?: number; edibleFraction?: number },
): PackageWeight {
  if (!observation) return { ok: false, reason: "missing_price" };
  const { basis, itemForm, weightSource } = observation;
  const unit = lookupUnit(observation.packageUnit);
  if (basis === "piece" || !unit) return { ok: false, reason: "sold_by_piece" };
  const gramPerUnit = unit.unit === "g" ? 1 : facts.densityGramPerMl;
  if (gramPerUnit === undefined || !(gramPerUnit > 0)) {
    return { ok: false, reason: "missing_density" };
  }
  const total = observation.packageWeight * unit.factor;
  const share = shareOfItem(observation, countedUnit, total);
  if (share === null) return { ok: false, reason: "multipack" };
  // Mengdene i oppskriftene er spiselig vekt (#645), så en hel vare rettes med samme regel som prisen.
  const { factor, gap } = ediblePriceFactor({
    basis,
    itemForm,
    edibleFraction: facts.edibleFraction,
  });
  if (gap) return { ok: false, reason: "unknown_edible_share" };
  const grams = Math.round((total * share * gramPerUnit) / factor);
  if (!(grams > 0)) return { ok: false, reason: "missing_price" };
  const drained = weightSource === "drained" || weightSource === "drained_estimated";
  return { ok: true, grams, kind: factor !== 1 ? "edible" : drained ? "drained" : "contents" };
}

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

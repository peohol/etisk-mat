import { ediblePriceFactor } from "./ediblePrice";
import { isDrainedWeight } from "./priceSnapshot";
import type { PackageWeightKind } from "./packageWeightNote";
import type { PriceObservation } from "./priceSnapshot";
import { lookupUnit } from "./quantityNotation";
import type { CanonicalUnit } from "./units";

/**
 * Vekten av «1 pakke» når kilden ikke oppgir den (ADR 0184 pkt. 12, issue #582): vekten av en vanlig norsk
 * pakke, hentet fra butikkvaren prisen er regnet ut fra. Tallet kommer alltid fra varen, aldri fra en
 * agent, og bare når en avgjort regel gir lov (`packageWeightGrant`).
 */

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

/** Det av prisobservasjonen vekten regnes ut fra. */
export type PackageItem = Pick<
  PriceObservation,
  "productName" | "packageWeight" | "packageUnit" | "weightSource" | "basis" | "itemForm"
>;

const SIZE = String.raw`(\d+(?:[.,]\d+)?)\s*(kg|hg|gram|gr|g|liter|l|dl|cl|ml)`;
/** «Maiskorn 3x198g»: antall beholdere og størrelsen på hver. */
const COUNT_FIRST = new RegExp(
  String.raw`(?<![\d.,])(\d+)\s*(?:stk\.?|pk|pakke)?\s*[x×]\s*${SIZE}(?!\p{L})`,
  "iu",
);
/** «Tomater hakket 400gx3»: størrelsen først. */
const SIZE_FIRST = new RegExp(String.raw`(?<![\d.,])${SIZE}\s*[x×]\s*(\d+)(?![\d.,])`, "iu");
/** Alt i navnet som tyder på flere beholdere, også når størrelsen på hver ikke står der. */
const MULTIPACK_HINT =
  /\d\s*[x×](?!\p{L})|(?<!\p{L})[x×]\s*\d|\d\s*\+\s*\d|(?:\d|multi|fler|duo|tri|twin)[\s-]*(?:pk|pakk|pakn|pack)/iu;
/** «Pølser 8 stk»: innholdet i en pakke eller pose, men kan være flere bokser eller flasker. */
const PIECES_HINT = /\d\s*stk(?!\p{L})/iu;
const HOLDS_PIECES: ReadonlySet<string> = new Set(["pakke", "pose"]);

function containersInName(name: string): { count: number; size: number; unit: string } | null {
  const number = (text: string | undefined) => Number(text?.replace(",", "."));
  const countFirst = COUNT_FIRST.exec(name);
  if (countFirst) {
    const [, count, size, unit] = countFirst;
    return { count: number(count), size: number(size), unit: unit ?? "" };
  }
  const sizeFirst = SIZE_FIRST.exec(name);
  if (!sizeFirst) return null;
  const [, size, unit, count] = sizeFirst;
  return { count: number(count), size: number(size), unit: unit ?? "" };
}

/**
 * Andelen av varens vekt som er i én beholder, eller `null` når vi ikke vet det. For en flerpakning er
 * prisens vekt summen av alle, så «1 boks» er bare én av dem, og det regnes bare ut når antall og
 * størrelse i navnet stemmer med vekten. «1 pakke» kan være hele flerpakningen.
 */
function shareOfItem(
  item: PackageItem,
  countedUnit: string,
  total: { quantity: number; unit: CanonicalUnit },
): number | null {
  const containers = containersInName(item.productName);
  if (containers === null) {
    const several =
      MULTIPACK_HINT.test(item.productName) ||
      (!HOLDS_PIECES.has(countedUnit) && PIECES_HINT.test(item.productName));
    return several ? null : 1;
  }
  const { count } = containers;
  const unit = lookupUnit(containers.unit);
  if (countedUnit === "pakke" || !(count > 0) || unit?.unit !== total.unit) return null;
  const contents = containers.size * unit.factor;
  if (isDrained(item)) {
    // En avrent vekt som får plass i én beholder, kan gjelde bare den ene.
    return total.quantity > contents && total.quantity <= count * contents ? 1 / count : null;
  }
  return Math.abs(total.quantity - count * contents) <= total.quantity * 0.02 ? 1 / count : null;
}

const isDrained = ({ weightSource }: PackageItem): boolean => isDrainedWeight(weightSource);

/** Spiselig vekt av én beholder (`countedUnit`) av butikkvaren, i hele gram. Ren funksjon. */
export function packageWeight(
  observation: PackageItem | undefined,
  countedUnit: string,
  facts: { densityGramPerMl?: number; edibleFraction?: number },
): PackageWeight {
  if (!observation) return { ok: false, reason: "missing_price" };
  const { basis, itemForm } = observation;
  const unit = lookupUnit(observation.packageUnit);
  if (basis === "piece" || !unit) return { ok: false, reason: "sold_by_piece" };
  const gramPerUnit = unit.unit === "g" ? 1 : facts.densityGramPerMl;
  if (gramPerUnit === undefined || !(gramPerUnit > 0)) {
    return { ok: false, reason: "missing_density" };
  }
  const total = observation.packageWeight * unit.factor;
  const share = shareOfItem(observation, countedUnit, { quantity: total, unit: unit.unit });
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
  const kind = factor !== 1 ? "edible" : isDrained(observation) ? "drained" : "contents";
  return { ok: true, grams, kind };
}

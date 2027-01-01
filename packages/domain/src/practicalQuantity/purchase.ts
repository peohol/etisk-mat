import { liquidOf, measuredAmount, packShares, type CandidateLine } from "./candidates";
import type { IngredientPack } from "./rules";

/**
 * Hva man må kjøpe for å få mengden man skal bruke (#998). Behovet fra hver rett legges sammen uavrundet, og først
 * summen rundes opp til hele pakninger eller stykker. To retter med en halv løk hver blir da én løk.
 */

/** Så mye kan det mangle før man trenger en til. Stykkvekter varierer mer enn dette. */
const SHORTFALL = 0.05;
/** Hver ekstra pakning må spare minst så stor del av behovet for å lønne seg: én boks à 400 g foran fire à 100 g. */
const EXTRA_PACK = 0.1;

/** Behovet for én vare, i alle enhetene den selges i. Tallene er antall og kan legges sammen. */
export interface PurchaseNeed {
  packs: readonly IngredientPack[];
  /** Antall av hver pakning hvis den var alene. `null` når det ikke kan regnes ut. */
  shares: readonly (number | null)[];
  /** Antall hele stykker, når varen kan kjøpes enkeltvis. */
  pieces: number | null;
  shortfall: number;
  /** Væsken helles av i alle rettene, så vekten av behovet er uten væske. */
  isDrained?: true;
}

export interface Purchase {
  /** Hele stykker (uten `pack`) eller hele pakninger. */
  units: { count: number; pack?: IngredientPack }[];
  /** Det man kjøper, delt på det man trenger. */
  ratio: number;
  isDrained?: true;
}

/** Det linjen trenger når den lages i `scale` ganger oppskriftens mengde. */
export function purchaseNeed(line: CandidateLine, scale: number): PurchaseNeed {
  const amount = measuredAmount(line, scale);
  const { gramPerPiece, displayQuantity, rule } = line;
  const isWholePieces = line.displayUnit === "stk" && line.countedUnit === undefined;
  const pieces = !rule.loose
    ? null
    : isWholePieces && displayQuantity !== undefined
      ? displayQuantity * scale
      : gramPerPiece && amount.grams !== undefined
        ? amount.grams / gramPerPiece
        : null;
  return {
    packs: rule.packs ?? [],
    shares: packShares(line, scale),
    pieces,
    shortfall: Math.min(SHORTFALL, rule.tolerance.down),
    ...(liquidOf(line) === "drained" ? { isDrained: true as const } : {}),
  };
}

/** Sier linjen hvor mange pakninger eller stykker som trengs? */
export const isKnownNeed = ({ pieces, shares }: PurchaseNeed): boolean =>
  pieces !== null || shares.some((share) => share !== null);

const plus = (a: number | null | undefined, b: number | null | undefined): number | null =>
  a == null || b == null ? null : a + b;

/**
 * Behovet i enheten varen åpnes og brukes i: hele stykker når den kan kjøpes enkeltvis, ellers pakningen. `null` når det er
 * ukjent, eller når pakningene er så ulike at vi ikke vet hvor mye som er igjen i den som er åpnet.
 */
export function unitsNeeded({
  packs,
  shares,
  pieces,
}: PurchaseNeed): { count: number; pack?: IngredientPack } | null {
  if (pieces !== null) return { count: pieces };
  const [pack] = packs;
  const [count] = shares;
  const isSameSize = shares.every(
    (share) => share != null && count != null && Math.abs(share - count) <= count * SHORTFALL,
  );
  return pack && count != null && isSameSize ? { count, pack } : null;
}

/** Samlet behov for samme vare i flere retter. Kan ett av dem ikke regnes i en enhet, kan ikke summen det heller. */
export const addPurchaseNeeds = (a: PurchaseNeed, b: PurchaseNeed): PurchaseNeed => ({
  packs: a.packs,
  shares: a.shares.map((share, index) => plus(share, b.shares[index])),
  pieces: plus(a.pieces, b.pieces),
  shortfall: Math.min(a.shortfall, b.shortfall),
  ...(a.isDrained && b.isDrained ? { isDrained: true as const } : {}),
});

/** En del av behovet, for eksempel det som alt er handlet. */
export const partOfNeed = (need: PurchaseNeed, part: number): PurchaseNeed => ({
  ...need,
  shares: need.shares.map((share) => share && share * part),
  pieces: need.pieces && need.pieces * part,
});

/** Antall pakker og stykker i kjøpet. */
export const unitCount = ({ units }: Pick<Purchase, "units">): number =>
  units.reduce((sum, { count }) => sum + count, 0);

/**
 * Kjøpet med `extra` enheter mer eller mindre, når en åpnet pakke ikke holder til neste rett, eller når det er igjen av en.
 * Gjelder bare varer som `unitsNeeded` kan telle, så alle enhetene er omtrent like store.
 */
export function withUnits(purchase: Purchase, extra: number): Purchase {
  const before = unitCount(purchase);
  const after = Math.max(1, before + extra);
  if (extra === 0 || before === 0) return purchase;
  let left = after;
  const units = purchase.units.flatMap((unit, index) => {
    const isLast = index === purchase.units.length - 1;
    const count = isLast ? left : Math.min(unit.count, left);
    left -= count;
    return count > 0 ? [{ ...unit, count }] : [];
  });
  return { ...purchase, units, ratio: (purchase.ratio * after) / before };
}

/** Antall hele for å dekke `exact`. Flyttallsstøy skal ikke gi en pakning til. */
const wholeUnits = (exact: number): number => Math.max(0, Math.ceil(exact - 1e-9));

interface PackOption {
  pack: IngredientPack;
  /** Hvor stor del av hele behovet én pakning dekker. */
  covers: number;
}

/** Alle måter å dekke behovet på, uten pakninger til overs. Den siste størrelsen fyller det som gjenstår. */
function packCombinations(
  [first, ...rest]: readonly PackOption[],
  missing: number,
): Purchase["units"][] {
  if (first === undefined) return [];
  const most = wholeUnits(missing / first.covers);
  const least = rest.length > 0 ? 0 : most;
  return Array.from({ length: most - least + 1 }, (_, index) => least + index).flatMap((count) => {
    const left = missing - count * first.covers;
    const own = count > 0 ? [{ count, pack: first.pack }] : [];
    if (left <= 1e-9) return [own];
    return packCombinations(rest, left).map((others) => [...own, ...others]);
  });
}

/** Det man må kjøpe, eller `null` når vi ikke vet hvordan varen selges. */
export function purchaseFor(need: PurchaseNeed): Purchase | null {
  const { packs, shares, pieces, shortfall } = need;
  if (pieces !== null && pieces > 0) {
    const count = wholeUnits(pieces * (1 - shortfall));
    return { units: [{ count }], ratio: count / pieces };
  }
  const options = packs
    .flatMap((pack, index): PackOption[] => {
      const share = shares[index];
      return share ? [{ pack, covers: 1 / share }] : [];
    })
    .sort((a, b) => b.covers - a.covers);
  const coverage = new Map(options.map(({ pack, covers }) => [pack, covers]));
  const cost = ({ units, ratio }: Purchase) =>
    // Litt for lite er like langt unna som litt for mye: til 400 g velges boksen på 400 g, ikke den på 390 g.
    Math.abs(ratio - 1) + EXTRA_PACK * units.reduce((sum, { count }) => sum + count, 0);
  return packCombinations(options, 1 - shortfall)
    .map((units) => ({
      units,
      ratio: units.reduce((sum, { count, pack }) => sum + count * coverage.get(pack!)!, 0),
      ...(need.isDrained ? { isDrained: true as const } : {}),
    }))
    .reduce<Purchase | null>(
      (best, option) => (best === null || cost(option) < cost(best) ? option : best),
      null,
    );
}

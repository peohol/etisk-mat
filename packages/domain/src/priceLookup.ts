import type { PriceItemForm } from "./ediblePrice";

/**
 * Prisoppslaget (`lookupKey`, ADR 0177): strekkodene en pris bygger på, skilt med komma. Den første er
 * hovedvaren, resten gir «typisk spenn». Etter hver strekkode står det om varen er hel eller renset
 * (issue #645), f.eks. «2000403200005:hel,2000403100008:hel». Prisrader fra før #645 mangler merkene.
 */

export const PRICE_LOOKUP_MAX_EANS = 10;
/** En strekkode (EAN/GTIN) har 8–14 sifre; kortere butikkoder (PLU) identifiserer ikke en vare. */
export const EAN_MIN_DIGITS = 8;
export const EAN_MAX_DIGITS = 14;
const EAN_PATTERN = new RegExp(`^\\d{${EAN_MIN_DIGITS},${EAN_MAX_DIGITS}}$`);

/** Er teksten en gyldig strekkode (bare sifre, riktig lengde)? */
export function isEan(value: string): boolean {
  return EAN_PATTERN.test(value.trim());
}

/** Merkene i oppslaget, slik agentene skriver og leser dem. */
export const PRICE_ITEM_FORM_LABELS = { whole: "hel", edible: "renset" } as const satisfies Record<
  PriceItemForm,
  string
>;
const FORM_BY_LABEL: ReadonlyMap<string, PriceItemForm> = new Map([
  [PRICE_ITEM_FORM_LABELS.whole, "whole"],
  [PRICE_ITEM_FORM_LABELS.edible, "edible"],
]);

const LONGEST_LABEL = Math.max(...Object.values(PRICE_ITEM_FORM_LABELS).map((l) => l.length));
/** Plass til flest mulige strekkoder med merke, og et mellomrom etter hvert komma. */
export const PRICE_LOOKUP_KEY_MAX_LENGTH =
  PRICE_LOOKUP_MAX_EANS * (EAN_MAX_DIGITS + 1 + LONGEST_LABEL + 2);

export interface PriceLookupItem {
  ean: string;
  /** Utelatt når oppslaget er uten merke (prisrader fra før #645). */
  itemForm?: PriceItemForm;
}

/** En vare i et nytt prisoppslag, der merket er påkrevd. */
export type MarkedPriceLookupItem = PriceLookupItem & { itemForm: PriceItemForm };

/** Skriver et oppslag slik `parsePriceLookupKey` leser det. */
export function formatPriceLookupKey(items: readonly PriceLookupItem[]): string {
  return items
    .map(({ ean, itemForm }) => (itemForm ? `${ean}:${PRICE_ITEM_FORM_LABELS[itemForm]}` : ean))
    .join(",");
}

/** Tolker et prisoppslag, eller null når formatet er ugyldig. */
export function parsePriceLookupKey(lookupKey: string): PriceLookupItem[] | null {
  const items: PriceLookupItem[] = [];
  for (const part of lookupKey.split(",")) {
    if (part.trim().length === 0) continue;
    const [ean = "", label, ...rest] = part.split(":").map((text) => text.trim());
    const itemForm = label === undefined ? undefined : FORM_BY_LABEL.get(label.toLowerCase());
    if (!isEan(ean) || rest.length > 0 || (label !== undefined && itemForm === undefined)) {
      return null;
    }
    items.push({ ean, ...(itemForm ? { itemForm } : {}) });
  }
  if (items.length === 0 || items.length > PRICE_LOOKUP_MAX_EANS) return null;
  return new Set(items.map((item) => item.ean)).size === items.length ? items : null;
}

/** Tolker et oppslag for en ny pris, der hver vare må være merket. Null når noe mangler. */
export function parseMarkedPriceLookupKey(lookupKey: string): MarkedPriceLookupItem[] | null {
  const items = parsePriceLookupKey(lookupKey);
  const marked = items?.filter(
    (item): item is MarkedPriceLookupItem => item.itemForm !== undefined,
  );
  return marked && marked.length === items?.length ? marked : null;
}

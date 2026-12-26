import type { PriceItemForm } from "./ediblePrice";

/**
 * Prisoppslaget (`lookupKey`, ADR 0177): varene en pris bygger på, skilt med komma. Den første er
 * hovedvaren, resten gir «typisk spenn». Etter hver vare står det om den er hel eller renset
 * (issue #645), f.eks. «2000403200005:hel,2000403100008:hel». Prisrader fra før #645 mangler merkene.
 *
 * En vare oppgis med strekkoden. Løsvekt o.l. uten strekkode oppgis med Kassalapps produkt-id og butikken
 * (issue #639), f.eks. «5103@JOKER_NO:hel», fordi en kort butikkode kan bety ulike varer i ulike butikker.
 * Selges samme vare under flere koder, skilles kodene med pluss: «5251@JOKER_NO+10265@SPAR_NO:hel».
 */

/** Flest koder i ett oppslag. Hver kode er ett kall mot Kassalapp. */
export const PRICE_LOOKUP_MAX_CODES = 10;
/** En strekkode (EAN/GTIN) har 8–14 sifre; kortere butikkoder (PLU) identifiserer ikke en vare. */
export const EAN_MIN_DIGITS = 8;
export const EAN_MAX_DIGITS = 14;
const EAN_PATTERN = new RegExp(`^\\d{${EAN_MIN_DIGITS},${EAN_MAX_DIGITS}}$`);

/** Er teksten en gyldig strekkode (bare sifre, riktig lengde)? */
export function isEan(value: string): boolean {
  return EAN_PATTERN.test(value.trim());
}

/** En vare uten strekkode: Kassalapps produkt-id og koden til butikken id-en gjelder. */
export interface StoreProduct {
  productId: number;
  storeCode: string;
}

const PRODUCT_ID_MAX_DIGITS = 9;
const STORE_CODE_MAX_LENGTH = 20;
const STORE_PRODUCT_PATTERN = new RegExp(
  `^([1-9]\\d{0,${PRODUCT_ID_MAX_DIGITS - 1}})@([A-Z0-9_]{1,${STORE_CODE_MAX_LENGTH}})$`,
);

/** Leser «5103@JOKER_NO», eller null når koden ikke er en butikkvare. */
export function parseStoreProduct(code: string): StoreProduct | null {
  const [, productId, storeCode] = STORE_PRODUCT_PATTERN.exec(code.trim()) ?? [];
  return productId && storeCode ? { productId: Number(productId), storeCode } : null;
}

/** Skriver en butikkvare slik `parseStoreProduct` leser den. */
export function formatStoreProduct({ productId, storeCode }: StoreProduct): string {
  return `${productId}@${storeCode}`;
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
const LONGEST_CODE = Math.max(EAN_MAX_DIGITS, PRODUCT_ID_MAX_DIGITS + 1 + STORE_CODE_MAX_LENGTH);
/** Plass til flest mulige koder med merke, og et mellomrom etter hvert komma. */
export const PRICE_LOOKUP_KEY_MAX_LENGTH =
  PRICE_LOOKUP_MAX_CODES * (LONGEST_CODE + 1 + LONGEST_LABEL + 2);

export interface PriceLookupItem {
  /** Strekkodene eller butikkvarene (`StoreProduct`) varen selges under; minst én. */
  codes: string[];
  /** Utelatt når oppslaget er uten merke (prisrader fra før #645). */
  itemForm?: PriceItemForm;
}

/** En vare i et nytt prisoppslag, der merket er påkrevd. */
export type MarkedPriceLookupItem = PriceLookupItem & { itemForm: PriceItemForm };

/** Skriver et oppslag slik `parsePriceLookupKey` leser det. */
export function formatPriceLookupKey(items: readonly PriceLookupItem[]): string {
  return items
    .map(({ codes, itemForm }) => {
      const item = codes.join("+");
      return itemForm ? `${item}:${PRICE_ITEM_FORM_LABELS[itemForm]}` : item;
    })
    .join(",");
}

/** Tolker et prisoppslag, eller null når formatet er ugyldig. */
export function parsePriceLookupKey(lookupKey: string): PriceLookupItem[] | null {
  const items: PriceLookupItem[] = [];
  for (const part of lookupKey.split(",")) {
    if (part.trim().length === 0) continue;
    const [item = "", label, ...rest] = part.split(":").map((text) => text.trim());
    const codes = item.split("+").map((code) => code.trim());
    const validCodes = codes.every((code) => isEan(code) || parseStoreProduct(code) !== null);
    const itemForm = label === undefined ? undefined : FORM_BY_LABEL.get(label.toLowerCase());
    if (!validCodes || rest.length > 0 || (label !== undefined && itemForm === undefined)) {
      return null;
    }
    items.push({ codes, ...(itemForm ? { itemForm } : {}) });
  }
  const all = items.flatMap((item) => item.codes);
  if (all.length === 0 || all.length > PRICE_LOOKUP_MAX_CODES) return null;
  return new Set(all).size === all.length ? items : null;
}

/** Tolker et oppslag for en ny pris, der hver vare må være merket. Null når noe mangler. */
export function parseMarkedPriceLookupKey(lookupKey: string): MarkedPriceLookupItem[] | null {
  const items = parsePriceLookupKey(lookupKey);
  const marked = items?.filter(
    (item): item is MarkedPriceLookupItem => item.itemForm !== undefined,
  );
  return marked && marked.length === items?.length ? marked : null;
}

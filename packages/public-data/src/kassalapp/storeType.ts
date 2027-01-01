import type { KassalappProduct } from "./api";

/**
 * Hva slags butikk en pris kommer fra (#641). Prisen skal stå for det folk vanligvis betaler, så grossister,
 * restsalg og spesialbutikker teller bare når varen ikke har en brukbar pris i dagligvare.
 */
export type StoreType =
  "dagligvare" | "grossist" | "restsalg" | "spesialbutikk" | "ukjent butikktype";

/** Alle butikkodene i et utvalg på 5175 varer i Kassalapp 1.1.2027. En ny butikk må legges til her. */
const STORE_TYPES: Readonly<Record<string, StoreType>> = {
  BUNNPRIS: "dagligvare",
  COOP_NO: "dagligvare",
  JOKER_NO: "dagligvare",
  KIWI: "dagligvare",
  MENY_NO: "dagligvare",
  ODA_NO: "dagligvare",
  REMA_1000: "dagligvare",
  SPAR_NO: "dagligvare",
  ENGROSSNETT_NO: "grossist",
  HAVARISTEN: "restsalg",
  HOLDBART: "restsalg",
  EUROPRIS_NO: "spesialbutikk",
  FUDI: "spesialbutikk",
  SLOWLY: "spesialbutikk",
};

/** Typen butikk. En butikk vi ikke kjenner, regnes ikke som dagligvare, så den ikke styrer prisen i det stille. */
export function storeTypeOf(product: Pick<KassalappProduct, "store">): StoreType {
  return STORE_TYPES[product.store?.code ?? ""] ?? "ukjent butikktype";
}

/** Prisene fra dagligvare når det finnes noen, ellers alle. `others` er de som da ikke teller med. */
export function preferGroceryStores<T>(
  offers: readonly T[],
  typeOf: (offer: T) => StoreType,
): { counted: T[]; others: T[] } {
  const grocery = offers.filter((offer) => typeOf(offer) === "dagligvare");
  return grocery.length > 0
    ? { counted: grocery, others: offers.filter((offer) => typeOf(offer) !== "dagligvare") }
    : { counted: [...offers], others: [] };
}

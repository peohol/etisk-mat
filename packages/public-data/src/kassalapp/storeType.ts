import type { KassalappProduct } from "./api";
import { splitByFreshness } from "./priceFreshness";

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

/** Butikkene som teller med i en pris, og hvorfor de andre ikke gjør det. */
export interface CountedOffers<T> {
  counted: T[];
  /** Har eldre eller ukjent prisdato (#640). */
  outdated: T[];
  /** Har fersk pris, men er ikke dagligvare når varen finnes der (#641). */
  notGrocery: T[];
}

/**
 * Butikkene som teller med i prisen: først de med fersk pris, så av dem bare dagligvare når varen har fersk
 * pris der. Rekkefølgen er regelen: en gammel dagligvarepris skal ikke slå en fersk pris fra en annen butikk.
 * Kassalapp beholder den siste prisen fra butikker den ikke lenger følger, og de kan være flere år gamle.
 * Brukes i prissøket, ved lagring og i fil-innhentingen, så de ikke kan velge ulikt.
 */
export function selectCountedOffers<T>(
  offers: readonly T[],
  of: {
    priceDate: (offer: T) => string | null | undefined;
    storeType: (offer: T) => StoreType;
    /** Når prisene er hentet (ISO). Avgjør hvilke som er ferske. */
    now: string;
  },
): CountedOffers<T> {
  const { fresh, outdated } = splitByFreshness(offers, of.priceDate, of.now);
  const grocery = fresh.filter((offer) => of.storeType(offer) === "dagligvare");
  return grocery.length > 0
    ? {
        counted: grocery,
        outdated,
        notGrocery: fresh.filter((offer) => of.storeType(offer) !== "dagligvare"),
      }
    : { counted: fresh, outdated, notGrocery: [] };
}

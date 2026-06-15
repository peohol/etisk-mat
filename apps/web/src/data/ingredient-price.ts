// Pris per ingrediens (kr/kg) fra det committede Kassalapp-snapshotet, for ingrediens­sidene.
// Faktatall med «Sist sjekket»-dato og Kassalapp-attribusjon – ingen skår. Selve kr/porsjon-
// estimatet for oppskrifter bygges av estimateRecipePricePerServing (recipe-data.ts) fra de samme
// prisbevisene; her eksponerer vi tallene for VISNING på den enkelte ingrediensen.
import { kassalappPriceSelection } from "@etisk-mat/public-data";

export interface IngredientPriceView {
  /** Hovedtall: representativ hverdagspris (kr/kg). */
  nokPerKg: number;
  /** Nedre «typisk» kr/kg (kun når et bånd finnes). */
  nokPerKgLow?: number;
  /** Øvre «typisk» kr/kg. */
  nokPerKgHigh?: number;
  /** Antall sammenlignbare varer båndet bygger på. */
  bandSampleSize?: number;
  /** Produktet hovedtallet bygger på (Kassalapp), for proveniens. */
  productName: string;
  store?: string;
  /** ISO-tidsstempel for når prisen ble hentet («Sist sjekket»). */
  retrievedAt: string;
}

const priceByIngredientId = new Map<string, IngredientPriceView>(
  kassalappPriceSelection.map((row) => [
    row.ingredientId,
    {
      nokPerKg: row.nokPerKg,
      nokPerKgLow: row.nokPerKgLow,
      nokPerKgHigh: row.nokPerKgHigh,
      bandSampleSize: row.bandSampleSize,
      productName: row.productName,
      store: row.store ?? undefined,
      retrievedAt: row.retrievedAt,
    },
  ]),
);

/** Pris for én ingrediens, eller null hvis vi ikke har et committet prisbevis for den. */
export function ingredientPriceView(ingredientId: string): IngredientPriceView | null {
  return priceByIngredientId.get(ingredientId) ?? null;
}

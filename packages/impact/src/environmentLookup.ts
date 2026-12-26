import { agribalyseProductForLookupKey, type AgribalyseLcaProduct } from "./agribalyseFallback";
import { pooreNemecekProducts } from "./pooreNemecek";

/**
 * Hvor miljøtallene til en ingrediens skal hentes fra, slik en agent oppgir det i `lookupKey`:
 *
 * - «agb:<kode>»: alle tallene fra AGRIBALYSE-raden.
 * - «<P&N-kategori>+agb:<kode>»: tallene fra Poore & Nemecek, og økotoksisiteten fra AGRIBALYSE-raden,
 *   fordi P&N ikke har den (#801).
 * - «<P&N-kategori>»: bare P&N. Slik så fyllinger ut før #801; `ecotox` mangler da.
 */
export type EnvironmentLookup =
  | { source: "agribalyse"; row: AgribalyseLcaProduct }
  | { source: "poore-nemecek"; product: string; ecotox?: AgribalyseLcaProduct };

const PRODUCT_NAMES: ReadonlySet<string> = new Set(
  pooreNemecekProducts.map(({ product }) => product),
);

/** Leser oppslaget, eller gir `null` når kategorien eller koden ikke finnes. */
export function parseEnvironmentLookupKey(lookupKey: string): EnvironmentLookup | null {
  const row = agribalyseProductForLookupKey(lookupKey);
  if (row) return { source: "agribalyse", row };
  if (PRODUCT_NAMES.has(lookupKey)) return { source: "poore-nemecek", product: lookupKey };
  const separator = lookupKey.lastIndexOf("+");
  if (separator < 0) return null;
  const product = lookupKey.slice(0, separator).trim();
  const ecotox = agribalyseProductForLookupKey(lookupKey.slice(separator + 1).trim());
  return ecotox && PRODUCT_NAMES.has(product) ? { source: "poore-nemecek", product, ecotox } : null;
}

/** Gir oppslaget alle tallene hull-oversikten krever (`hasEnvironmentCoverage`)? */
export function isCompleteEnvironmentLookup(lookupKey: string): boolean {
  const lookup = parseEnvironmentLookupKey(lookupKey);
  return lookup !== null && (lookup.source === "agribalyse" || lookup.ecotox !== undefined);
}

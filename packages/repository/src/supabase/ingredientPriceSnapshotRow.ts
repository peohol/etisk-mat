import { IngredientPriceSnapshot } from "@etisk-mat/domain";
import type { VersionedSnapshotRowStore } from "./versionedSnapshotStore";

/** Rad i `ingredient_price_snapshots` (snake_case). Numeric-kolonner kan komme som streng fra PostgREST. */
export interface IngredientPriceSnapshotRow {
  id: string;
  ingredient_id: string;
  source_record_id: string;
  ean: string | null;
  product_name: string;
  store: string | null;
  nok_per_kg: number | string;
  nok_per_kg_low: number | string | null;
  nok_per_kg_high: number | string | null;
  band_sample_size: number | null;
  currency: string;
  source_price: number | string | null;
  package_weight: number | string;
  package_unit: string;
  weight_source: string;
  basis: string;
  url: string | null;
  retrieved_at: string;
  origin: string;
  lookup_key: string;
  rationale: string;
  created_by: string;
  /** Mangler i svaret til migrasjonen er kjørt. */
  search_term?: string | null;
  /** Mangler i svaret til migrasjonen er kjørt. */
  source_price_date?: string | null;
  /** Mangler i svaret til migrasjonen er kjørt. */
  source_store_count?: number | null;
  /** Mangler i svaret til migrasjonen er kjørt. */
  item_form?: string | null;
  low_item_form?: string | null;
  high_item_form?: string | null;
  created_at: string;
  retracted_at: string | null;
  retracted_reason: string | null;
}

/** Lagringsuavhengig port for de versjonerte prisradene (ADR 0177). */
export type IngredientPriceSnapshotRowStore = VersionedSnapshotRowStore<IngredientPriceSnapshotRow>;

const num = (value: number | string): number => (typeof value === "number" ? value : Number(value));
const optNum = (value: number | string | null): number | undefined =>
  value === null ? undefined : num(value);

/** Mapper en lagret rad tilbake til en validert `IngredientPriceSnapshot`. */
export function fromIngredientPriceSnapshotRow(
  row: IngredientPriceSnapshotRow,
): IngredientPriceSnapshot {
  const low = optNum(row.nok_per_kg_low);
  const high = optNum(row.nok_per_kg_high);
  return IngredientPriceSnapshot.parse({
    id: row.id,
    ingredientId: row.ingredient_id,
    sourceRecordId: row.source_record_id,
    ean: row.ean,
    productName: row.product_name,
    store: row.store,
    nokPerKg: num(row.nok_per_kg),
    ...(low !== undefined ? { nokPerKgLow: low } : {}),
    ...(high !== undefined ? { nokPerKgHigh: high } : {}),
    ...(row.band_sample_size !== null ? { bandSampleSize: row.band_sample_size } : {}),
    currency: row.currency,
    sourcePrice: row.source_price === null ? null : num(row.source_price),
    packageWeight: num(row.package_weight),
    packageUnit: row.package_unit,
    weightSource: row.weight_source,
    basis: row.basis,
    url: row.url,
    ...(row.source_price_date ? { sourcePriceDate: row.source_price_date } : {}),
    ...(row.source_store_count ? { sourceStoreCount: row.source_store_count } : {}),
    retrievedAt: row.retrieved_at,
    origin: row.origin,
    lookupKey: row.lookup_key,
    rationale: row.rationale,
    createdBy: row.created_by,
    ...(row.search_term ? { searchTerm: row.search_term } : {}),
    ...(row.item_form ? { itemForm: row.item_form } : {}),
    ...(row.low_item_form ? { lowItemForm: row.low_item_form } : {}),
    ...(row.high_item_form ? { highItemForm: row.high_item_form } : {}),
    createdAt: row.created_at,
    retractedAt: row.retracted_at,
    retractedReason: row.retracted_reason,
  });
}

import { IngredientPriceSnapshot } from "@etisk-mat/domain";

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
  created_at: string;
  retracted_at: string | null;
  retracted_reason: string | null;
}

/** Lagringsuavhengig port for de versjonerte prisradene (ADR 0177). */
export interface IngredientPriceSnapshotRowStore {
  /** Legger inn én ny versjon (validert NewIngredientPriceSnapshot). Returnerer ny id. */
  insertSnapshot(snapshot: unknown): Promise<string>;
  /** Trekker én rad tilbake. `false` når den ikke fantes eller allerede var trukket tilbake. */
  retractSnapshot(id: string, reason: string): Promise<boolean>;
  /** Gjeldende rad per ingrediens (nyeste ikke-tilbaketrukne), alle sider hentet. */
  selectCurrent(): Promise<IngredientPriceSnapshotRow[]>;
  /** Om raden er trukket tilbake: `true`/`false`, eller `null` når den ikke finnes. */
  selectRetracted(id: string): Promise<boolean | null>;
}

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
    retrievedAt: row.retrieved_at,
    origin: row.origin,
    lookupKey: row.lookup_key,
    rationale: row.rationale,
    createdBy: row.created_by,
    createdAt: row.created_at,
    retractedAt: row.retracted_at,
    retractedReason: row.retracted_reason,
  });
}

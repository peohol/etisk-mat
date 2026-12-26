import { IngredientDataBorrow } from "@etisk-mat/domain";

/**
 * Rad i `ingredient_data_borrows` (snake_case) – ÉT datalån per låntaker (ADR 0130/0131). Utlånerne
 * (`nutrition_from_id`/`density_from_id`) er nullable; minst én er satt (DB-CHECK + domeneskjema).
 * `created_at`/`updated_at` er row-metadata satt av DB-en (domeneobjektet har ingen timestamps).
 */
export interface IngredientDataBorrowRow {
  ingredient_id: string;
  nutrition_from_id: string | null;
  density_from_id: string | null;
  /** «same_food» eller «proxy» (#683). Mangler i rader lest før kolonnen fantes. */
  nutrition_match?: string | null;
  rationale: string;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `ingredient_data_borrows` (datalån som et globalt register). */
export interface IngredientDataBorrowRowStore {
  /**
   * Setter inn / oppdaterer ÉT lån atomisk (upsert på `ingredient_id`, samtidighetstrygt – ingen
   * les-endre-skriv). `borrow` er en validert `IngredientDataBorrow` (domeneform, camelCase); RPC-en
   * plukker feltene rett fra jsonb og setter timestamps med `now()`.
   */
  upsertBorrow(borrow: unknown): Promise<void>;
  /** Sletter ÉT lån (no-op hvis det ikke finnes). */
  deleteBorrow(ingredientId: string): Promise<void>;
  /** Henter alle lån, ordnet etter låntaker-id. */
  selectAll(): Promise<IngredientDataBorrowRow[]>;
}

/** Mapper en lagret rad tilbake til et validert `IngredientDataBorrow`. */
export function fromIngredientDataBorrowRow(row: IngredientDataBorrowRow): IngredientDataBorrow {
  return IngredientDataBorrow.parse({
    ingredientId: row.ingredient_id,
    ...(row.nutrition_from_id !== null ? { nutritionFromId: row.nutrition_from_id } : {}),
    ...(row.density_from_id !== null ? { densityFromId: row.density_from_id } : {}),
    ...(row.nutrition_match ? { nutritionMatch: row.nutrition_match } : {}),
    rationale: row.rationale,
  });
}

import { StoredIngredientGapHint } from "@etisk-mat/domain";

/**
 * Rad i `ingredient_gap_hints` (snake_case) – ÉN admin-hint per hull (ingrediens + dimensjon), Fase 5.
 * `comment`/`source_url`/`submitted_by` er nullable. `created_at`/`updated_at`/`status` er row-metadata
 * satt av DB-en / RPC-en.
 */
export interface IngredientGapHintRow {
  ingredient_id: string;
  dimension: string;
  comment: string | null;
  source_url: string | null;
  status: string;
  submitted_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `ingredient_gap_hints`. */
export interface IngredientGapHintRowStore {
  /**
   * Setter inn / oppdaterer ÉN hint atomisk (upsert på (ingredient_id, dimension), samtidighetstrygt).
   * `hint` er en validert `IngredientGapHint` (domeneform, camelCase); RPC-en plukker feltene rett fra
   * jsonb og setter timestamps med `now()`.
   */
  upsertHint(hint: unknown): Promise<void>;
  /** Sletter ÉN hint (no-op hvis den ikke finnes). */
  deleteHint(ingredientId: string, dimension: string): Promise<void>;
  /** Henter alle hint, nyeste (sist oppdatert) først. */
  selectAll(): Promise<IngredientGapHintRow[]>;
}

/** Mapper en lagret rad til en validert `StoredIngredientGapHint`. */
export function fromIngredientGapHintRow(row: IngredientGapHintRow): StoredIngredientGapHint {
  return StoredIngredientGapHint.parse({
    ingredientId: row.ingredient_id,
    dimension: row.dimension,
    ...(row.comment !== null ? { comment: row.comment } : {}),
    ...(row.source_url !== null ? { sourceUrl: row.source_url } : {}),
    status: row.status,
    ...(row.submitted_by !== null ? { submittedBy: row.submitted_by } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

import { IngredientReviewDecision } from "@etisk-mat/domain";

/** Rad i `ingredient_review_decisions`-tabellen (snake_case). */
export interface IngredientReviewDecisionRow {
  id: string;
  ingredient_id: string;
  decision: string;
  matched_ingredient_id: string | null;
  reviewed_by: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `ingredient_review_decisions`. */
export interface IngredientReviewDecisionRowStore {
  /** Upsert på `ingredient_id`: en ny avgjørelse ERSTATTER den forrige for samme ingrediens. */
  upsertByIngredient(row: IngredientReviewDecisionRow): Promise<void>;
  selectById(id: string): Promise<IngredientReviewDecisionRow | null>;
  selectByIngredient(ingredientId: string): Promise<IngredientReviewDecisionRow | null>;
  selectAll(): Promise<IngredientReviewDecisionRow[]>;
  deleteByIngredient(ingredientId: string): Promise<boolean>;
}

/** Mapper en validert IngredientReviewDecision til en databaserad. */
export function toIngredientReviewDecisionRow(
  decision: IngredientReviewDecision,
): IngredientReviewDecisionRow {
  return {
    id: decision.id,
    ingredient_id: decision.ingredientId,
    decision: decision.decision,
    matched_ingredient_id: decision.matchedIngredientId ?? null,
    reviewed_by: decision.reviewedBy ?? null,
    notes: decision.notes ?? null,
    created_at: decision.createdAt,
    updated_at: decision.updatedAt,
  };
}

/** Mapper en databaserad tilbake til en validert IngredientReviewDecision. */
export function fromIngredientReviewDecisionRow(
  row: IngredientReviewDecisionRow,
): IngredientReviewDecision {
  return IngredientReviewDecision.parse({
    id: row.id,
    ingredientId: row.ingredient_id,
    decision: row.decision,
    ...(row.matched_ingredient_id !== null
      ? { matchedIngredientId: row.matched_ingredient_id }
      : {}),
    ...(row.reviewed_by !== null ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.notes !== null ? { notes: row.notes } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

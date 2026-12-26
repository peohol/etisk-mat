import { RecipeReviewDecision } from "@etisk-mat/domain";

/** Rad i `recipe_review_decisions`-tabellen (snake_case). */
export interface RecipeReviewDecisionRow {
  id: string;
  candidate_id: string;
  decision: string;
  reviewed_by: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `recipe_review_decisions`. */
export interface RecipeReviewDecisionRowStore {
  /** Upsert på `candidate_id`: en ny avgjørelse ERSTATTER den forrige for samme kandidat. */
  upsertByCandidate(row: RecipeReviewDecisionRow): Promise<void>;
  /** Setter inn bare når kandidaten ikke har en beslutning fra før. `true` hvis raden ble lagt inn. */
  insertIfAbsent(row: RecipeReviewDecisionRow): Promise<boolean>;
  /** Bytter ut nettopp raden med denne id-en, for samme kandidat. `false` når den ikke finnes lenger. */
  replaceById(previousId: string, row: RecipeReviewDecisionRow): Promise<boolean>;
  selectById(id: string): Promise<RecipeReviewDecisionRow | null>;
  selectByCandidate(candidateId: string): Promise<RecipeReviewDecisionRow | null>;
  selectAll(): Promise<RecipeReviewDecisionRow[]>;
  deleteByCandidate(candidateId: string): Promise<boolean>;
}

/** Mapper en validert RecipeReviewDecision til en databaserad. */
export function toRecipeReviewDecisionRow(decision: RecipeReviewDecision): RecipeReviewDecisionRow {
  return {
    id: decision.id,
    candidate_id: decision.candidateId,
    decision: decision.decision,
    reviewed_by: decision.reviewedBy ?? null,
    notes: decision.notes ?? null,
    created_at: decision.createdAt,
    updated_at: decision.updatedAt,
  };
}

/** Mapper en databaserad tilbake til en validert RecipeReviewDecision. */
export function fromRecipeReviewDecisionRow(row: RecipeReviewDecisionRow): RecipeReviewDecision {
  return RecipeReviewDecision.parse({
    id: row.id,
    candidateId: row.candidate_id,
    decision: row.decision,
    ...(row.reviewed_by !== null ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.notes !== null ? { notes: row.notes } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

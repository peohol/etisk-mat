import { GapNotApplicableReason, IngredientGapDimension } from "@etisk-mat/domain";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Ett datahull (ingrediens + område). Id-en er som lagret: fil-id eller databasens UUID. */
export interface IngredientGapRef {
  ingredientId: string;
  dimension: IngredientGapDimension;
}

/** Et hull som er godkjent som «ikke aktuelt», med grunnen. */
export interface ApprovedNotApplicableGap extends IngredientGapRef {
  reason: GapNotApplicableReason;
}

/**
 * Datahullene som er merket «ikke aktuelt» OG godkjent av kontrollen (ADR 0178). Merkinger som venter på
 * kontroll er ikke med. Kaster ved lesefeil, så kalleren selv velger det trygge utfallet.
 */
export async function listApprovedNotApplicableGaps(
  client: SupabaseClient,
): Promise<ApprovedNotApplicableGap[]> {
  const { data, error } = await client
    .from("ingredient_gap_not_applicable")
    .select("ingredient_id, dimension, reason")
    .eq("status", "approved");
  if (error) throw new Error(`Lesing av «ikke aktuelt»-merkinger feilet: ${error.message}`);
  return ((data ?? []) as Array<{ ingredient_id: string; dimension: string; reason: string }>).map(
    (row) => ({
      ingredientId: row.ingredient_id,
      dimension: IngredientGapDimension.parse(row.dimension),
      reason: GapNotApplicableReason.parse(row.reason),
    }),
  );
}

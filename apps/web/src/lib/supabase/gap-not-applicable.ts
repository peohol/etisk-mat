import { cache } from "react";
import { gapDimensionKey } from "@etisk-mat/domain";
import { listApprovedNotApplicableGaps, type IngredientGapRef } from "@etisk-mat/repository";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Avklarte hull som `gapDimensionKey`-nøkler på den ene ingrediens-id-en. */
export function closedGapKeys(gaps: readonly IngredientGapRef[]): Set<string> {
  return new Set(
    gaps.map((gap) => gapDimensionKey(canonicalIngredientId(gap.ingredientId), gap.dimension)),
  );
}

/**
 * Hullene som er avklart som «ikke aktuelt» OG godkjent av kontrollen (ADR 0178), som
 * `gapDimensionKey(ingrediens, område)`. Bare lesing. Kaster aldri: uten Supabase eller ved lesefeil
 * gir den et tomt sett, så hullene vises som åpne (det trygge utfallet – en oppskrift blir aldri
 * «klar» fordi en lesing feilet, og summene merkes som minstemål). Memoisert per forespørsel.
 */
export const loadClosedGapKeys = cache(async (): Promise<ReadonlySet<string>> => {
  const client = createSupabaseAdminClient();
  if (!client) return new Set();
  try {
    return closedGapKeys(await listApprovedNotApplicableGaps(client));
  } catch {
    return new Set();
  }
});

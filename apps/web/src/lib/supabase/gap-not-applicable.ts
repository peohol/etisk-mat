import { cache } from "react";
import {
  gapDimensionKey,
  type GapNotApplicableReason,
  type IngredientGapDimension,
} from "@etisk-mat/domain";
import {
  listApprovedNotApplicableGaps,
  type ApprovedNotApplicableGap,
  type IngredientGapRef,
} from "@etisk-mat/repository";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const closedGapKey = ({ ingredientId, dimension }: IngredientGapRef): string =>
  gapDimensionKey(canonicalIngredientId(ingredientId), dimension);

/** Avklarte hull som `gapDimensionKey`-nøkler på den ene ingrediens-id-en. */
export function closedGapKeys(gaps: readonly IngredientGapRef[]): Set<string> {
  return new Set(gaps.map(closedGapKey));
}

/** Grunnen til at hvert område er «ikke aktuelt» for én ingrediens. Andre områder er ikke med. */
export function closedGapReasonsFor(
  gaps: readonly ApprovedNotApplicableGap[],
  ingredientId: string,
): Partial<Record<IngredientGapDimension, GapNotApplicableReason>> {
  const id = canonicalIngredientId(ingredientId);
  return Object.fromEntries(
    gaps
      .filter((gap) => canonicalIngredientId(gap.ingredientId) === id)
      .map((gap) => [gap.dimension, gap.reason]),
  );
}

/**
 * Hullene som er avklart som «ikke aktuelt» OG godkjent av kontrollen (ADR 0178). Bare lesing. Kaster
 * aldri: uten Supabase eller ved lesefeil gir den en tom liste, så hullene vises som åpne (det trygge
 * utfallet – en oppskrift blir aldri «klar» fordi en lesing feilet, og summene merkes som minstemål).
 * Memoisert per forespørsel.
 */
const loadApprovedGaps = cache(async (): Promise<readonly ApprovedNotApplicableGap[]> => {
  const client = createSupabaseAdminClient();
  if (!client) return [];
  try {
    return await listApprovedNotApplicableGaps(client);
  } catch {
    return [];
  }
});

/** De godkjente hullene som `gapDimensionKey(ingrediens, område)`. */
export const loadClosedGapKeys = cache(async (): Promise<ReadonlySet<string>> =>
  closedGapKeys(await loadApprovedGaps()),
);

/** {@link closedGapReasonsFor} med de godkjente hullene i databasen. */
export async function loadClosedGapReasons(ingredientId: string) {
  return closedGapReasonsFor(await loadApprovedGaps(), ingredientId);
}

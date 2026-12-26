import "server-only";
import { gapDimensionKey } from "@etisk-mat/domain";
import { listApprovedNotApplicableGaps } from "@etisk-mat/repository";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Hullene som er avklart som «ikke aktuelt» OG godkjent av kontrollen (ADR 0178), som
 * `gapDimensionKey(ingrediens, område)`. Bare lesing. Kaster aldri: uten Supabase eller ved lesefeil
 * gir den et tomt sett, så hullene vises som åpne (det trygge utfallet – en oppskrift blir aldri
 * «klar» fordi en lesing feilet).
 */
export async function loadClosedGapKeys(): Promise<Set<string>> {
  const client = createSupabaseAdminClient();
  if (!client) return new Set();
  try {
    return new Set(
      (await listApprovedNotApplicableGaps(client)).map((gap) =>
        gapDimensionKey(canonicalIngredientId(gap.ingredientId), gap.dimension),
      ),
    );
  } catch {
    return new Set();
  }
}

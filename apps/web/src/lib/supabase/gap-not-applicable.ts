import "server-only";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import { gapDimensionKey } from "@/data/ingredient-gaps-core";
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
    const { data, error } = await client
      .from("ingredient_gap_not_applicable")
      .select("ingredient_id, dimension")
      .eq("status", "approved");
    if (error || !data) return new Set();
    return new Set(
      (data as Array<{ ingredient_id: string; dimension: string }>).map((row) =>
        gapDimensionKey(canonicalIngredientId(row.ingredient_id), row.dimension),
      ),
    );
  } catch {
    return new Set();
  }
}

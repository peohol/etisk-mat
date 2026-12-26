import "server-only";
import type { EvidenceItem } from "@etisk-mat/domain";
import {
  NUTRITION_UNAVAILABLE,
  type IngredientCurrentNutrition,
  type NutritionUnavailable,
} from "@etisk-mat/agent-api";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { loadBorrowExpansionStrict } from "@/lib/supabase/ingredient-data-borrow";
import { loadCurrentNutritionSnapshotsStrict } from "@/lib/supabase/ingredient-nutrition-snapshots";
import { describeCurrentNutrition } from "./current-nutrition-core";

/** Korpusets egne næringsbevis per ingrediens-id. */
const corpusHealthById = new Map<string, EvidenceItem[]>();
for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
  if (item.dimension !== "health" || item.subjectId === undefined) continue;
  const list = corpusHealthById.get(item.subjectId) ?? [];
  list.push(item);
  corpusHealthById.set(item.subjectId, list);
}

/**
 * Næringstallene skåringen bruker for ingrediensen nå (samme kilder som ingredienssiden og
 * oppskriftsskåren): korpusets egne tall, ellers et datalån eller en versjonert Matvaretabellen-rad.
 * Kan lånene eller radene ikke leses, svares `unavailable`, så kontrolløren ikke tar en lesefeil for
 * en manglende fylling.
 */
export async function currentNutritionFor(ingredient: {
  id: string;
  slug: string;
}): Promise<IngredientCurrentNutrition | NutritionUnavailable | null> {
  const id = ingredientIdentity.canonicalIdForRow(ingredient);
  const corpusEvidence = corpusHealthById.get(id) ?? [];
  if (corpusEvidence.length > 0) {
    return describeCurrentNutrition(id, {
      corpusEvidence,
      borrowedEvidence: [],
      borrow: null,
      snapshot: null,
    });
  }
  const [expansion, snapshots] = await Promise.all([
    loadBorrowExpansionStrict(),
    loadCurrentNutritionSnapshotsStrict(),
  ]);
  if (expansion === null || snapshots === null) return NUTRITION_UNAVAILABLE;
  return describeCurrentNutrition(id, {
    corpusEvidence: [],
    borrowedEvidence: expansion.borrowedHealthEvidenceByIngredientId.get(id) ?? [],
    borrow: expansion.borrowInfoFor(id),
    snapshot: snapshots.find((row) => row.ingredientId === id) ?? null,
  });
}

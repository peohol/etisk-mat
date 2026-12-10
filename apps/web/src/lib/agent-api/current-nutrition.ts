import "server-only";
import type { EvidenceItem } from "@etisk-mat/domain";
import {
  NUTRITION_UNAVAILABLE,
  type IngredientCurrentNutrition,
  type NutritionUnavailable,
} from "@etisk-mat/agent-api";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/published-recipes";
import { ingredientFileIdForDbId } from "@/data/ingredient-id-bridge";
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
 * Fil-id-ene ingrediensen kan ha tall på: id-en selv, fil-id-en bak en database-id (deterministisk
 * id-bro over hele korpuset og utkastene), og kjente ingredienser med samme slug.
 */
function candidateKeys(ingredient: { id: string; slug: string }): string[] {
  const bySlug = [
    ...matvaretabellenImport.ingredients,
    ...loadPipelineReference().ingredientDrafts,
  ].filter((item) => item.slug === ingredient.slug);
  const fromBridge = ingredientFileIdForDbId(ingredient.id);
  return [
    ...new Set([
      ingredient.id,
      ...(fromBridge ? [fromBridge] : []),
      ...bySlug.map((item) => item.id),
    ]),
  ];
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
  const keys = candidateKeys(ingredient);
  const own = keys.find((key) => (corpusHealthById.get(key) ?? []).length > 0);
  if (own !== undefined) {
    return describeCurrentNutrition(own, {
      corpusEvidence: corpusHealthById.get(own) ?? [],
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
  for (const key of keys) {
    const described = describeCurrentNutrition(key, {
      corpusEvidence: [],
      borrowedEvidence: expansion.borrowedHealthEvidenceByIngredientId.get(key) ?? [],
      borrow: expansion.borrowInfoFor(key),
      snapshot: snapshots.find((row) => row.ingredientId === key) ?? null,
    });
    if (described) return described;
  }
  return null;
}

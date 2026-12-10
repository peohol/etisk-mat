import "server-only";
import type { EvidenceItem } from "@etisk-mat/domain";
import type { IngredientCurrentNutrition } from "@etisk-mat/agent-api";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadGapCatalogueIngredients } from "@/data/published-ingredients";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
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
 * oppskriftsskåren): korpusets egne tall, ellers en versjonert Matvaretabellen-rad eller et datalån.
 * Agent-API-et ser databasens id; tallene kan stå på korpus-id-en med samme slug.
 */
export async function currentNutritionFor(ingredient: {
  id: string;
  slug: string;
}): Promise<IngredientCurrentNutrition | null> {
  const [catalogue, expansion, snapshots] = await Promise.all([
    loadGapCatalogueIngredients(),
    loadActiveBorrowExpansion(),
    loadCurrentNutritionSnapshotsStrict(),
  ]);
  const keys = [
    ingredient.id,
    ...catalogue.filter((item) => item.slug === ingredient.slug).map((item) => item.id),
  ];
  for (const key of keys) {
    const described = describeCurrentNutrition(key, {
      corpusEvidence: corpusHealthById.get(key) ?? [],
      borrowedEvidence: expansion.borrowedHealthEvidenceByIngredientId.get(key) ?? [],
      borrow: expansion.borrowInfoFor(key),
      snapshot: (snapshots ?? []).find((row) => row.ingredientId === key) ?? null,
    });
    if (described) return described;
  }
  return null;
}

import type { EvidenceItem } from "@etisk-mat/domain";
import { matvaretabellenImport } from "./snapshot";

/**
 * Ingrediensene det kan lånes næringsinnhold fra (datalån, ADR 0130/0131): korpus-ingredienser med egne,
 * kildebelagte næringsbevis fra Matvaretabellen-snapshotet i repoet. Én liste, delt av admin-datalånet
 * og agent-API-ets «fyll hull» for næring (ADR 0177), så begge veiene godtar nøyaktig de samme utlånerne.
 */
export interface NutritionLender {
  id: string;
  slug: string;
  name: string;
}

const idsWithNutrition = new Set(
  (matvaretabellenImport.evidence as EvidenceItem[])
    .filter(
      (item) =>
        item.subjectType === "ingredient" && item.dimension === "health" && Boolean(item.subjectId),
    )
    .map((item) => item.subjectId as string),
);

export const NUTRITION_LENDERS: readonly NutritionLender[] = matvaretabellenImport.ingredients
  .filter((ingredient) => idsWithNutrition.has(ingredient.id))
  .map((ingredient) => ({
    id: ingredient.id,
    slug: ingredient.slug,
    name: ingredient.canonicalName,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, "nb"));

const LENDER_IDS: ReadonlySet<string> = new Set(NUTRITION_LENDERS.map((lender) => lender.id));

/** Har ingrediensen egne næringsbevis i korpuset, så den kan låne bort næringsinnhold? */
export function isNutritionLender(ingredientId: string): boolean {
  return LENDER_IDS.has(ingredientId);
}

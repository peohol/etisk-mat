import type { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { loadPipelineReference } from "@/data/published-recipes";

/**
 * Delt regel for HVILKE ingredienser som kan få et kildedyr (ADR 0136). Kildedyr-klassifisering gjelder
 * KUN animalske ingredienser (speiler `ANIMAL_CATEGORIES` i `welfareScoreV1`), og utenlandske
 * meieriprodukter (f.eks. parmesan) holdes bevisst ute – de norske velferdsrubrikkene gjelder ikke for
 * dem (Codex P2). Én kilde til denne regelen, delt av kildedyr-admin (`/admin/welfare-source`) og
 * «fyll hull»-godkjenningen, så de tre stedene aldri kan divergere.
 */
const ANIMAL_CATEGORIES: ReadonlySet<Ingredient["category"]> = new Set([
  "kjøtt",
  "fisk_skalldyr",
  "egg",
  "meieri",
]);

/** Kan denne ingrediensen få et kildedyr? (Animalsk kategori, og ikke et utenlandsk meieriprodukt.) */
export function isEligibleWelfareIngredient(ingredient: Ingredient): boolean {
  return ANIMAL_CATEGORIES.has(ingredient.category) && !NON_NORWEGIAN_DAIRY_IDS.has(ingredient.id);
}

let cachedIds: ReadonlySet<string> | undefined;

/**
 * Id-ene til alle kvalifiserte animalske ingredienser (Matvaretabellen + pipeline-utkast) – de eneste
 * som trygt kan klassifiseres/godkjennes for dyrevelferd. Bygges én gang (deterministisk fra det
 * statiske korpuset) og memoiseres på modulnivå.
 */
export function eligibleWelfareIngredientIds(): ReadonlySet<string> {
  if (!cachedIds) {
    cachedIds = new Set(
      [...matvaretabellenImport.ingredients, ...loadPipelineReference().ingredientDrafts]
        .filter(isEligibleWelfareIngredient)
        .map((ingredient) => ingredient.id),
    );
  }
  return cachedIds;
}

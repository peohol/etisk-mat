import "server-only";
import type { EvidenceItem, WelfareSourceAnimal } from "@etisk-mat/domain";
import { unionIngredientDataBorrows, unionIngredientWelfareSources } from "@etisk-mat/domain";
import { INGREDIENT_WELFARE_SOURCES, NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { INGREDIENT_DATA_BORROWS, matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadIngredientDataBorrows } from "@/lib/supabase/ingredient-data-borrow";
import { loadIngredientWelfareSources } from "@/lib/supabase/ingredient-welfare-source";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";
import { recipeUsageByStorageId, resolveIngredientStorageId } from "@/data/ingredient-registry";
import { publishedRecipes } from "@/lib/recipe-data";
import type {
  CurrentBorrowView,
  LenderOption,
} from "@/app/ingredienser/[slug]/IngredientAdminModules";

/*
 * Server-side datainnhenting for admin-modulene på ingredienssiden (ADR 0152): datalån, kildedyr og
 * «ikke i bruk». Bygges KUN når betrakteren er admin.
 */

/** Ingredienser det kan lånes fra (Matvaretabellen), med hva de faktisk har av data. */
const LENDERS: LenderOption[] = (() => {
  const withNutrition = new Set(
    (matvaretabellenImport.evidence as EvidenceItem[])
      .filter(
        (item) =>
          item.subjectType === "ingredient" &&
          item.dimension === "health" &&
          Boolean(item.subjectId),
      )
      .map((item) => item.subjectId as string),
  );
  return matvaretabellenImport.ingredients
    .map((ingredient) => ({
      id: ingredient.id,
      name: ingredient.canonicalName,
      hasNutrition: withNutrition.has(ingredient.id),
      hasDensity:
        ingredient.densityGramPerMl !== undefined &&
        Number.isFinite(ingredient.densityGramPerMl) &&
        ingredient.densityGramPerMl > 0,
    }))
    .filter((lender) => lender.hasNutrition || lender.hasDensity)
    .sort((a, b) => a.name.localeCompare(b.name, "nb"));
})();

const lenderNameById = new Map(LENDERS.map((lender) => [lender.id, lender.name]));

export interface IngredientAdminExtras {
  lenders: LenderOption[];
  borrow: CurrentBorrowView | null;
  welfare: { sourceAnimal: WelfareSourceAnimal; rationale: string; fromDb: boolean } | null;
  welfareEligible: boolean;
  welfareIneligibleReason?: string;
  unused: boolean;
  deletable: boolean;
}

/**
 * Admin-tilleggene for én ingrediensside. `isCatalog` = katalog-/korpusingrediens (fixture-id);
 * ellers en live databaserad (uuid).
 */
export async function buildIngredientAdminExtras(input: {
  ingredientId: string;
  isCatalog: boolean;
}): Promise<IngredientAdminExtras> {
  const [dbBorrows, dbWelfare, recipes] = await Promise.all([
    loadIngredientDataBorrows(),
    loadIngredientWelfareSources(),
    publishedRecipes(),
  ]);

  // Datalån: DB vinner over seed per ingrediens; `fromDb` styrer om lånet kan fjernes (seed-lån kan
  // bare overstyres – de er innebygd i koden).
  const dbBorrowIds = new Set(dbBorrows.map((borrow) => borrow.ingredientId));
  const activeBorrow = unionIngredientDataBorrows(INGREDIENT_DATA_BORROWS, dbBorrows).find(
    (borrow) => borrow.ingredientId === input.ingredientId,
  );
  const borrow: CurrentBorrowView | null = activeBorrow
    ? {
        lenderName:
          lenderNameById.get(activeBorrow.nutritionFromId ?? activeBorrow.densityFromId ?? "") ??
          "en lignende ingrediens",
        borrowsNutrition: activeBorrow.nutritionFromId !== undefined,
        borrowsDensity: activeBorrow.densityFromId !== undefined,
        rationale: activeBorrow.rationale,
        fromDb: dbBorrowIds.has(input.ingredientId),
      }
    : null;

  // Kildedyr: DB vinner over seed; `fromDb` styrer om valget kan fjernes.
  const dbWelfareIds = new Set(dbWelfare.map((entry) => entry.ingredientId));
  const activeWelfare = unionIngredientWelfareSources(INGREDIENT_WELFARE_SOURCES, dbWelfare).find(
    (entry) => entry.ingredientId === input.ingredientId,
  );
  const welfareEligible = eligibleWelfareIngredientIds().has(input.ingredientId);
  const welfareIneligibleReason = NON_NORWEGIAN_DAIRY_IDS.has(input.ingredientId)
    ? "Dette er et utenlandsk meieriprodukt (f.eks. parmesan) – de norske dyrevelferdsvurderingene gjelder ikke for det."
    : undefined;

  // Bruk: er ingrediensen referert av noen publisert oppskrift? Katalog-id-er broes til lagrings-id.
  const usage = recipeUsageByStorageId(recipes);
  const storageId = input.isCatalog
    ? resolveIngredientStorageId(input.ingredientId)
    : input.ingredientId;
  const unused = (usage.get(storageId) ?? 0) === 0;

  return {
    lenders: LENDERS,
    borrow,
    welfare: activeWelfare
      ? {
          sourceAnimal: activeWelfare.sourceAnimal,
          rationale: activeWelfare.rationale,
          fromDb: dbWelfareIds.has(input.ingredientId),
        }
      : null,
    welfareEligible,
    ...(welfareIneligibleReason ? { welfareIneligibleReason } : {}),
    unused,
    // Kun databasens egne (live) ingredienser kan slettes; katalogen er innebygd.
    deletable: !input.isCatalog && unused,
  };
}

/**
 * Bruksopptelling (lagrings-id → antall oppskrifter) for «Ikke i bruk»-merking i ingredienslisten.
 * En ingrediens er ubrukt når den ikke finnes i denne mappen. Katalog-id-er broes med
 * `resolveIngredientStorageId` før oppslag.
 */
export async function ingredientUsageByStorage(): Promise<Map<string, number>> {
  return recipeUsageByStorageId(await publishedRecipes());
}

import "server-only";
import type { EvidenceItem, WelfareSourceAnimal } from "@etisk-mat/domain";
import {
  dropBorrowsFromDeletedLenders,
  unionIngredientDataBorrows,
  unionIngredientWelfareSources,
} from "@etisk-mat/domain";
import { INGREDIENT_WELFARE_SOURCES, NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { INGREDIENT_DATA_BORROWS, matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadIngredientDataBorrows } from "@/lib/supabase/ingredient-data-borrow";
import { loadDeletedIngredientKeys } from "@/lib/supabase/ingredient-admin-state";
import { loadIngredientWelfareSources } from "@/lib/supabase/ingredient-welfare-source";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";
import { recipeUsageByStorageId } from "@/data/ingredient-registry";
import { publishedRecipes } from "@/lib/recipe-data";
import { loadPipelineReference } from "@/data/published-recipes";
import { ingredientDeletability } from "@/lib/ingredient-deletability-core";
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
  /** Trygt å slette? `unused` er ikke nok alene – se under. */
  deletable: boolean;
  /**
   * Hvor mange ANDRE ingredienser låner nærings-/tetthetsdata FRA denne (ADR 0174). Sletter admin
   * ingrediensen, mister de dataen og står igjen med hull – vises som en advarsel før sletting.
   */
  dependentBorrowerCount: number;
}

/** Admin-tilleggene for én ingrediensside. */
export async function buildIngredientAdminExtras(input: {
  ingredientId: string;
}): Promise<IngredientAdminExtras> {
  const [dbBorrows, dbWelfare, recipes, deletedLenderIds] = await Promise.all([
    loadIngredientDataBorrows(),
    loadIngredientWelfareSources(),
    publishedRecipes(),
    loadDeletedIngredientKeys(),
  ]);

  // Datalån: DB vinner over seed per ingrediens; `fromDb` styrer om lånet kan fjernes (seed-lån kan
  // bare overstyres – de er innebygd i koden). Lån mot en slettet utlåner beskjæres bort (ADR 0174),
  // så en ingrediens som lånte fra en nå-slettet kilde vises som et hull, ikke et dødt lån.
  const allBorrows = unionIngredientDataBorrows(INGREDIENT_DATA_BORROWS, dbBorrows);
  const dbBorrowIds = new Set(dbBorrows.map((borrow) => borrow.ingredientId));
  const activeBorrow = dropBorrowsFromDeletedLenders(allBorrows, deletedLenderIds).find(
    (borrow) => borrow.ingredientId === input.ingredientId,
  );

  // Hvor mange låner FRA denne ingrediensen? (Talt på det u-beskårne settet – ingrediensen er ennå
  // ikke slettet; dette er nettopp konsekvensen admin advares om før en sletting.)
  const dependentBorrowerCount = new Set(
    allBorrows
      .filter(
        (borrow) =>
          borrow.nutritionFromId === input.ingredientId ||
          borrow.densityFromId === input.ingredientId,
      )
      .map((borrow) => borrow.ingredientId),
  ).size;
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
  // Importert meieri kan ha fått norsk melkeku som stedfortreder etter en regel (ADR 0190 pkt. 7). Da
  // skal redaktøren se valget og kunne fjerne det, ikke en tekst om at vurderingen ikke gjelder.
  const foreignDairy = NON_NORWEGIAN_DAIRY_IDS.has(input.ingredientId);
  const foreignDairyProxy = foreignDairy && dbWelfareIds.has(input.ingredientId);
  const welfareEligible =
    eligibleWelfareIngredientIds().has(input.ingredientId) || foreignDairyProxy;
  const welfareIneligibleReason =
    foreignDairy && !foreignDairyProxy
      ? "Dette er et utenlandsk meieriprodukt (f.eks. parmesan) – de norske dyrevelferdsvurderingene gjelder ikke for det."
      : undefined;

  const { unused, deletable } = ingredientDeletability({
    ingredientId: input.ingredientId,
    recipes,
    recipeIngredientIds: loadPipelineReference().recipeIngredientIds,
  });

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
    deletable,
    dependentBorrowerCount,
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

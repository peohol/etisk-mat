import { describe, expect, it } from "vitest";
import type { PriceObservation, Recipe } from "@etisk-mat/domain";
import {
  expandPriceSnapshots,
  kassalappPriceSelection,
  REGISTERED_PRICE_ITEM_FORMS,
  SEED_PRICE_EXPANSION,
  withItemForms,
} from "@etisk-mat/public-data";
import { edibleFractionOf, SEED_BORROW_EXPANSION } from "@/data/ingredient-data-borrow";
import { ingredientEdiblePrice, ingredientPriceView } from "@/data/ingredient-price";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView } from "@/lib/recipe-data";
import { shoppingContributions } from "@/lib/shopping-list/contributions";

/** Pris per spiselig kilo gjennom hele nettsiden (issue #645). Fasittallene er regnet for hånd. */
const base = loadFallbackRecipes().find((recipe) => recipe.slug === "speilegg")!;

function recipeWith(...lines: [ingredientId: string, grams: number][]): Recipe {
  return {
    ...base,
    servings: 1,
    ingredients: lines.map(([ingredientId, grams]) => ({
      ingredientId,
      displayQuantity: grams,
      displayUnit: "g" as const,
      canonicalQuantity: grams,
      canonicalUnit: "g" as const,
      optional: false,
    })),
  };
}

function viewWith(recipe: Recipe, ...rows: Partial<PriceObservation>[]) {
  const prices = {
    ...SEED_PRICE_EXPANSION,
    observationByIngredientId: new Map(SEED_PRICE_EXPANSION.observationByIngredientId),
  };
  for (const row of rows) {
    const known = prices.observationByIngredientId.get(row.ingredientId!)!;
    prices.observationByIngredientId.set(row.ingredientId!, { ...known, ...row });
  }
  return pipelineRecipeView(recipe, undefined, undefined, undefined, undefined, prices);
}

const MELON = "ing-mvt-vannmelon";
const melonRow = { ingredientId: MELON, nokPerKgLow: undefined, nokPerKgHigh: undefined };

describe("pris per spiselig kilo på nettsiden (#645)", () => {
  it("oppskrift, handleliste og ingrediensside regner likt", () => {
    const { nokPerKg } = SEED_PRICE_EXPANSION.observationByIngredientId.get(MELON)!;
    const view = viewWith(recipeWith([MELON, 200]), melonRow);
    const expected = (0.2 * nokPerKg) / 0.46;
    expect(view.priceUncorrectedIngredients).toEqual([]);
    expect(view.priceBreakdown?.[0]?.costPerServingNok).toBeCloseTo(expected, 6);
    expect(shoppingContributions(view, [MELON], "exact")[0]?.priceCentralNok).toBeCloseTo(
      expected,
      6,
    );
    const shown = ingredientEdiblePrice(
      ingredientPriceView(MELON)!,
      edibleFractionOf(MELON, SEED_BORROW_EXPANSION),
    );
    expect(shown).toMatchObject({ kind: "corrected", ediblePercent: 46 });
    expect(shown?.kind === "corrected" && shown.nokPerKg).toBeCloseTo(nokPerKg / 0.46, 6);
  });

  it("uten merke på varen brukes butikkprisen, og oppskriften sier fra", () => {
    const { nokPerKg } = SEED_PRICE_EXPANSION.observationByIngredientId.get(MELON)!;
    const view = viewWith(recipeWith([MELON, 200]), { ...melonRow, itemForm: undefined });
    expect(view.priceBreakdown?.[0]?.costPerServingNok).toBeCloseTo(0.2 * nokPerKg, 6);
    expect(view.priceUncorrectedIngredients).toEqual(["Vannmelon"]);
  });

  it("en ingrediens som låner næring, låner også spiselig andel", () => {
    // Rødløk låner fra løk: 93 % (Matvaretabellen, kildekode 283).
    expect(edibleFractionOf("ing-rodlok", SEED_BORROW_EXPANSION)).toBe(0.93);
  });

  it("prisene i det committede snapshotet er merket der noe ikke spises", () => {
    // Disse har en nyere, merket prisrad i databasen; reserveprisen her får forbehold om den brukes.
    const replacedInDatabase = [
      "ing-mvt-basilikum",
      "ing-mvt-dill",
      "ing-mvt-jalape-o",
      "ing-mvt-koriander",
      "ing-mvt-persille",
      "ing-mvt-reker",
    ];
    const uncertain = kassalappPriceSelection
      .map((row) => withItemForms(row))
      .filter(
        (row) =>
          ingredientEdiblePrice(
            { ...ingredientPriceView(row.ingredientId)!, observation: row },
            edibleFractionOf(row.ingredientId, SEED_BORROW_EXPANSION),
          )?.kind === "unknown",
      )
      .map((row) => row.ingredientId);
    expect(uncertain.sort()).toEqual(replacedInDatabase);
    for (const id of replacedInDatabase) {
      expect(REGISTERED_PRICE_ITEM_FORMS.some((item) => item.ingredientId === id)).toBe(true);
    }
  });

  it("databaserader får merket fra oppslaget", () => {
    const row = SEED_PRICE_EXPANSION.observationByIngredientId.get(MELON)!;
    const { itemForm: _itemForm, ...unmarked } = row;
    const expansion = expandPriceSnapshots([
      {
        ...unmarked,
        id: "00000000-0000-4000-8000-000000000001",
        sourceRecordId: "src-kassalapp",
        origin: "agent",
        lookupKey: "7000000000001:renset",
        rationale: "Ferdig kuttet melon.",
        createdBy: "test",
        createdAt: "2026-12-26T07:00:00.000Z",
        retractedAt: null,
        retractedReason: null,
      },
    ]);
    expect(expansion.observationByIngredientId.get(MELON)?.itemForm).toBe("edible");
  });
});

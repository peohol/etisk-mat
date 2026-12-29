import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acquireUsdaSnapshot,
  INGREDIENT_DATA_BORROWS,
  NewIngredientNutritionSnapshot,
  nutritionSnapshotData,
} from "@etisk-mat/matvaretabellen";
import { Recipe } from "@etisk-mat/domain";
import laks from "../../../../data/pipeline/recipes/recipe-ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker.json";
import pico from "../../../../data/pipeline/recipes/recipe-pico-de-gallo.json";
import { expandBorrowsFor, nutritionTableNote } from "@/data/ingredient-data-borrow";
import { pipelineRecipeView } from "./recipe-data";

const SAUCE = "ing-sterk-chilisaus";

const acquired = await acquireUsdaSnapshot("174527");
if (!acquired.ok) throw new Error(acquired.message);
const snapshot = NewIngredientNutritionSnapshot.parse({
  ingredientId: SAUCE,
  ingredientName: "Sterk chilisaus",
  sourceRecordId: "src-usda-fooddata-central",
  foodId: "174527",
  foodName: acquired.foodName,
  row: acquired.row,
  sourceCodes: acquired.sourceCodes,
  origin: "agent",
  lookupKey: "fdc:174527",
  rationale: "Test.",
  createdBy: "arbeid",
});
const usda = expandBorrowsFor(INGREDIENT_DATA_BORROWS, [
  {
    id: "db-1",
    ingredientId: SAUCE,
    ...nutritionSnapshotData({ ...snapshot, id: "3f2a9c1e-0000-4000-8000-000000000000" }),
  },
]);

const sources = (view: ReturnType<typeof pipelineRecipeView>) =>
  view.nutritionSources.map((source) => source.title);
const sauceSalt = (view: ReturnType<typeof pipelineRecipeView>) =>
  view.ingredientContributions.find((line) => line.ingredientId === SAUCE)?.nutrients.g_salt;

describe("næring fra USDA i oppskriftene (#941)", () => {
  // Skårene har et tidsstempel; uten fast klokke er to like visninger ikke like.
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-29T09:00:00.000Z") }));
  afterEach(() => vi.useRealTimers());

  it("laksen får saltet fra sausen, og kilden vises", () => {
    const recipe = Recipe.parse(laks.recipe);
    const before = pipelineRecipeView(recipe);
    expect(sauceSalt(before)).toBeUndefined();
    expect(sources(before)).toEqual(["Matvaretabellen"]);

    const after = pipelineRecipeView(recipe, usda);
    // Regnet for hånd: 50 ml saus med vekten til eddik (1 g/ml) er 50 g. 2,643 g natrium × 2,5 = 6,6075 g salt
    // per 100 g, altså 3,30375 g salt i retten og 1,10 g per porsjon. Kilden til oppskriften tilsier ca. 1 g.
    expect(recipe.servings).toBe(3);
    expect(sauceSalt(after)).toBeCloseTo(3.30375, 5);
    expect(sources(after)).toEqual(expect.arrayContaining(["USDA FoodData Central"]));
  });

  it("pico de gallo bruker sausen uten mengde og er uendret", () => {
    const recipe = Recipe.parse(pico.recipe);
    expect(pipelineRecipeView(recipe, usda)).toEqual(pipelineRecipeView(recipe));
  });

  it("ingredienssiden sier hvor tallene kommer fra", () => {
    const info = usda.borrowInfoFor(SAUCE);
    // Vektlånet fra eddiken består ved siden av.
    expect(info).toMatchObject({
      reserveTableTitle: "USDA FoodData Central",
      densityFrom: { id: "ing-mvt-eplecidereddik" },
    });
    expect(nutritionTableNote("Sterk chilisaus", info)).toBe(
      "Matvaretabellen har ikke sterk chilisaus, så næringsinnholdet er hentet fra den amerikanske tabellen " +
        "USDA FoodData Central. Norske varer kan være litt annerledes.",
    );
    expect(nutritionTableNote("Lønnesirup", { standInFoodName: "Sirup" })).toBe(
      "Matvaretabellen har ikke lønnesirup, så vi bruker næringsinnholdet i «Sirup», som er det nærmeste vi " +
        "har funnet. Tallene er derfor mer usikre.",
    );
    expect(nutritionTableNote("Løk", null)).toBeNull();
  });
});

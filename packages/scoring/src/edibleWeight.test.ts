import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe, type EdiblePriceInput } from "@etisk-mat/domain";
import {
  buildEffectiveRecipe,
  estimateRecipeEnvironmentPerServing,
  estimateRecipeNutrientsPerServing,
  estimateRecipePricePerServing,
  resolveIngredientMassGrams,
} from "./index";

/*
 * Uavhengig fasit for vekt oppgitt med bein (#868), regnet for hånd fra kildetallene:
 *   1350 g kyllingdeler uten skinn, 74 % spiselig (Matvaretabellen 03.332): 1350 × 0,74 = 999 g
 *   Butikkpris 109 kr/kg. Varen selges med skinn (03.225, 78 % spiselig), og beinet er det samme (#886):
 *     bein 1350 × 0,26 = 351 g, kjøpt 351 ÷ 0,22 = 1595,4545 g, og 1,5954545 × 109 = 173,904545 kr
 *     andel av varen som spises: 999 ÷ 1595,4545 = 0,6261538
 *   20 g protein per 100 g: 999 × 0,20 = 199,8 g
 *   10 kg CO2e per kg: 0,999 × 10 = 9,99 kg
 */
const TS = "2026-12-28T05:00:00.000Z";
const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

const chicken = (overrides: object = {}) =>
  Ingredient.parse({
    id: "ing-kylling",
    canonicalName: "Kylling",
    slug: "kylling",
    category: "kjøtt",
    edibleFraction: 0.66,
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });

const evidence = (dimension: string, value: number, valueUnit: string, valueBasis: string) =>
  EvidenceItem.parse({
    id: `ev-${dimension}`,
    subjectType: "ingredient",
    subjectId: "ing-kylling",
    claim: dimension,
    dimension,
    value,
    valueUnit,
    valueBasis,
    source: SOURCE,
    confidence: 0.8,
    retrievedAt: TS,
  });

const recipeOf = (lines: object[], id = "recipe-1") =>
  Recipe.parse({
    id,
    title: "Kyllinggryte",
    slug: id,
    servings: 1,
    ingredients: lines,
    steps: ["Kok alt."],
    source: SOURCE,
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });

const grams = (quantity: number, overrides: object = {}) => ({
  ingredientId: "ing-kylling",
  displayQuantity: quantity,
  displayUnit: "g",
  canonicalQuantity: quantity,
  canonicalUnit: "g",
  ...overrides,
});
const PARTS = grams(1350, {
  note: "uten skinn",
  form: "i deler",
  edibleWeight: { fraction: 0.74, foodId: "03.332" },
});

/** Andelen av varen slik den selges: uten skinn (03.332) er mindre enn 74 %, med skinn (03.225) er 78 %. */
const SOLD_FRACTIONS = new Map([
  ["03.332", 0.62615385],
  ["03.225", 0.78],
]);

const WHOLE_ITEM: EdiblePriceInput = { nokPerKg: 109, basis: "weight", itemForm: "whole" };

function calculate(
  recipe: Recipe,
  { ingredient = chicken(), price = WHOLE_ITEM, recipesById = new Map<string, Recipe>() } = {},
) {
  const input = {
    recipe,
    recipesById,
    ingredientsById: new Map([["ing-kylling", ingredient]]),
    evidenceByIngredientId: new Map([
      [
        "ing-kylling",
        [
          evidence("health", 20, "g_protein", "per_100g"),
          evidence("environment", 10, "kg_co2e", "per_kg"),
          evidence("price", 109, "nok", "per_kg"),
        ],
      ],
    ]),
  };
  return {
    nutrients: estimateRecipeNutrientsPerServing(input),
    environment: estimateRecipeEnvironmentPerServing(input),
    price: estimateRecipePricePerServing({
      ...input,
      priceByIngredientId: new Map([["ing-kylling", price]]),
      soldFractionByFoodId: SOLD_FRACTIONS,
    }),
  };
}

describe("vekt oppgitt med bein (#868)", () => {
  const protein = (result: ReturnType<typeof calculate>) => JSON.stringify(result.nutrients);

  it("1350 g kyllingdeler er 999 g spiselig, og koster det 1595 g med skinn koster i butikken (#886)", () => {
    const { nutrients, environment, price } = calculate(recipeOf([PARTS]));
    expect(nutrients.totalResolvedMassGrams).toBeCloseTo(999, 6);
    expect(environment.totalResolvedMassGrams).toBeCloseTo(999, 6);
    expect(price.price?.nokPerServing).toBeCloseTo(173.904545, 4);
    expect(price.uncorrectedPriceIngredientIds).toEqual([]);
    expect(protein({ nutrients, environment, price })).toContain("199.8");
    expect(JSON.stringify(environment)).toContain("9.99");
  });

  it("kylling med skinn prises etter vekten i oppskriften, som før", () => {
    const line = grams(1350, { edibleWeight: { fraction: 0.78, foodId: "03.225" } });
    // 1,350 × 109 = 147,15 kr
    expect(calculate(recipeOf([line])).price.price?.nokPerServing).toBeCloseTo(147.15, 6);
  });

  it("er butikkvaren alt uten bein, prises det som spises", () => {
    const price = { ...WHOLE_ITEM, itemForm: "edible" as const };
    // 0,999 kg × 109 = 108,891 kr
    expect(calculate(recipeOf([PARTS]), { price }).price.price?.nokPerServing).toBeCloseTo(
      108.891,
      6,
    );
  });

  it("en linje uten merket er uendret: 1350 g spises, og hel vare deles på ingrediensens andel", () => {
    const { nutrients, price } = calculate(recipeOf([grams(1350, { note: "uten skinn" })]));
    expect(nutrients.totalResolvedMassGrams).toBe(1350);
    // 1,350 × 109 ÷ 0,66 = 222,954…
    expect(price.price?.nokPerServing).toBeCloseTo(222.954545, 5);
  });

  it("sier oppskriften selv at vekten er med bein, brukes ingrediensens andel overalt", () => {
    const { nutrients, price } = calculate(recipeOf([grams(1000, { note: "med bein" })]));
    expect(nutrients.totalResolvedMassGrams).toBeCloseTo(660, 6);
    expect(price.price?.nokPerServing).toBeCloseTo(109, 6);
  });

  it("mangler andelen, er vekten ukjent, og ingenting regnes ut", () => {
    const ingredient = chicken({ edibleFraction: undefined });
    const line = recipeOf([grams(1000, { note: "med bein" })]);
    expect(resolveIngredientMassGrams(line.ingredients[0]!, ingredient)).toMatchObject({
      ok: false,
      reason: "missing_edible_fraction",
    });
    const { nutrients, environment, price } = calculate(line, { ingredient });
    expect(nutrients.totalResolvedMassGrams).toBe(0);
    expect(environment.totalResolvedMassGrams).toBe(0);
    expect(price.price).toBeUndefined();
  });

  it("i en underoppskrift regnes vekten om én gang, og prisen følger vekten man kjøper", () => {
    const sub = recipeOf([PARTS], "recipe-sub");
    const parent = recipeOf([grams(499.5, { subRecipeId: "recipe-sub" })]);
    const recipesById = new Map([["recipe-sub", sub]]);
    // Halvparten av underoppskriften: 499,5 g spiselig, 797,727 g kjøpt: 0,797727 × 109 = 86,952 kr
    const { nutrients, price } = calculate(parent, { recipesById });
    expect(nutrients.totalResolvedMassGrams).toBeCloseTo(499.5, 6);
    expect(price.price?.nokPerServing).toBeCloseTo(86.952273, 4);
  });

  it("en ukjent andel i en underoppskrift blir ikke til spiselig vekt", () => {
    const ingredient = chicken({ edibleFraction: undefined });
    const other = { ...chicken(), id: "ing-lok", canonicalName: "Løk", slug: "lok" };
    const sub = recipeOf(
      [grams(500, { note: "med bein" }), grams(100, { ingredientId: "ing-lok" })],
      "recipe-sub",
    );
    const ingredientsById = new Map([
      ["ing-kylling", ingredient],
      ["ing-lok", other],
    ]);
    const { effectiveRecipe } = buildEffectiveRecipe(
      recipeOf([grams(100, { subRecipeId: "recipe-sub" })]),
      { recipesById: new Map([["recipe-sub", sub]]), ingredientsById },
    );
    const bone = effectiveRecipe.ingredients.find((line) => line.ingredientId === "ing-kylling")!;
    expect(resolveIngredientMassGrams(bone, ingredient).ok).toBe(false);
  });
});

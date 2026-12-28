import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import {
  buildEffectiveRecipe,
  estimateRecipeEnvironmentPerServing,
  estimateRecipeNutrientsPerServing,
  estimateRecipePricePerServing,
  resolveRecipeMassLines,
  unresolvedWeightLines,
} from "./index";

/*
 * Uavhengig fasit for panering (#869), regnet for hånd:
 *   600 g fisk, 200 g mel, 20 g salt i melet, 200 g strø
 *     mel:  600 × 0,045 = 27 g      (27 ÷ 200 = 0,135)
 *     salt: 20 × 0,135 = 2,7 g
 *     strø: 600 × 0,18 = 108 g
 *   10 g protein per 100 g av alt: (600 + 27 + 2,7 + 108) ÷ 10 = 73,77 g
 *   1 kg CO2e per kg av alt: 0,7377 kg
 *   100 kr per kg av alt man kjøper: (600 + 200 + 20 + 200) ÷ 10 = 102 kr
 * Lysingen (#919): 200 g fisk, 130 g strø, 27 g olje i strøet, 5 g olje dryppet over
 *     strø: 200 × 0,23 = 46 g; olje i strøet: 27 × 46 ÷ 130 = 9,554 g; oljen over: 5 g
 *     protein: (200 + 46 + 9,554 + 5) ÷ 10 = 26,055 g; pris: (200 + 130 + 27 + 5) ÷ 10 = 36,2 kr
 */
const TS = "2026-12-28T10:00:00.000Z";
const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};
const NAMES = {
  fisk: ["Torsk", "fisk_skalldyr"],
  kjott: ["Svinekjøtt", "kjøtt"],
  mel: ["Hvetemel", "korn"],
  salt: ["Salt", "krydder_urter"],
  panko: ["Panko", "korn"],
  olje: ["Olivenolje", "fett_olje"],
} as const;
type Name = keyof typeof NAMES;

const ingredientsById = new Map(
  Object.entries(NAMES).map(([id, [canonicalName, category]]) => [
    id,
    Ingredient.parse({
      id,
      canonicalName,
      slug: id,
      category,
      evidenceIds: [],
      isExampleData: true,
      createdAt: TS,
      updatedAt: TS,
    }),
  ]),
);
const evidenceByIngredientId = new Map(
  Object.keys(NAMES).map((id) => [
    id,
    (
      [
        ["health", 10, "g_protein", "per_100g"],
        ["environment", 1, "kg_co2e", "per_kg"],
        ["price", 100, "nok", "per_kg"],
      ] as const
    ).map(([dimension, value, valueUnit, valueBasis]) =>
      EvidenceItem.parse({
        id: `ev-${id}-${dimension}`,
        subjectType: "ingredient",
        subjectId: id,
        claim: dimension,
        dimension,
        value,
        valueUnit,
        valueBasis,
        source: SOURCE,
        confidence: 0.8,
        retrievedAt: TS,
      }),
    ),
  ]),
);

const grams = (ingredientId: Name, quantity: number, role?: string, extra: object = {}) => ({
  ingredientId,
  displayQuantity: quantity,
  displayUnit: "g",
  canonicalQuantity: quantity,
  canonicalUnit: "g",
  ...(role ? { coating: { role } } : {}),
  ...extra,
});
const recipeOf = (ingredients: object[], id = "panert") =>
  Recipe.parse({
    id,
    title: "Panert fisk",
    slug: id,
    servings: 1,
    ingredients,
    steps: ["Vend fisken i mel og strø."],
    source: SOURCE,
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
const COATED = [
  grams("fisk", 600, "coated"),
  grams("mel", 200, "flour"),
  grams("salt", 20, "flour_mix"),
  grams("panko", 200, "crumb"),
];
const input = (recipe: Recipe, others: Recipe[] = []) => ({
  recipe,
  ingredientsById,
  evidenceByIngredientId,
  recipesById: new Map(others.map((item) => [item.id, item])),
  soldFractionByFoodId: new Map<string, number>(),
});
const eaten = (recipe: Recipe) =>
  resolveRecipeMassLines(recipe, ingredientsById).resolvedMassLines.map((item) => item.grams);

/** Protein, CO2e og pris for hele retten. */
function totals(recipe: Recipe, others?: Recipe[]) {
  const basis = input(recipe, others);
  const price = estimateRecipePricePerServing(basis);
  return {
    protein:
      estimateRecipeNutrientsPerServing(basis).nutrientsPerServing.g_protein?.gramsPerServing,
    co2e: estimateRecipeEnvironmentPerServing(basis).environmentPerServing.kg_co2e
      ?.amountPerServing,
    nok: price.price?.nokPerServing,
    priced: price.lineItems.map((item) => item.grams),
  };
}

describe("panering i beregningene (#869)", () => {
  it("næring og klima regnes av det som fester seg, og prisen av alt", () => {
    const recipe = recipeOf(COATED);
    const [fish, flour, salt, panko] = eaten(recipe);
    expect(fish).toBe(600);
    expect(flour).toBeCloseTo(27, 6);
    expect(salt).toBeCloseTo(2.7, 6);
    expect(panko).toBeCloseTo(108, 6);
    const result = totals(recipe);
    expect(result.protein).toBeCloseTo(73.77, 6);
    expect(result.co2e).toBeCloseTo(0.7377, 6);
    expect(result.nok).toBeCloseTo(102, 6);
    expect(result.priced).toEqual([600, 200, 20, 200]);
  });

  it("olje blandet i strøet følger strøet, annen olje teller fullt, og prisen gjelder alt (#919)", () => {
    const lines = (oilInCrumb?: string) =>
      recipeOf([
        grams("fisk", 200, "coated"),
        grams("panko", 130, "crumb"),
        grams("olje", 27, oilInCrumb),
        grams("olje", 5),
      ]);
    const [, crumb, mixed, drizzled] = eaten(lines("crumb_mix"));
    expect(crumb).toBeCloseTo(46, 6);
    expect(mixed).toBeCloseTo(9.554, 3);
    expect(drizzled).toBe(5);
    const result = totals(lines("crumb_mix"));
    expect(result.protein).toBeCloseTo(26.055, 3);
    expect(result.nok).toBeCloseTo(36.2, 6);
    // Uten merkingen teller all oljen, som før.
    expect(eaten(lines())[2]).toBe(27);
  });

  it("regner av fisken uten bein", () => {
    // 1000 g × 0,6 = 600 g spiselig fisk gir samme mel og strø.
    const withBone = grams("fisk", 1000, "coated", {
      edibleWeight: { fraction: 0.6, foodId: "04.001" },
    });
    expect(eaten(recipeOf([withBone, ...COATED.slice(1)]))[1]).toBeCloseTo(27, 6);
  });

  it("regner alt når maten ikke er fisk, og når det ikke er panering", () => {
    expect(eaten(recipeOf([grams("kjott", 600, "coated"), ...COATED.slice(1)]))).toEqual([
      600, 200, 20, 200,
    ]);
    const none = recipeOf([grams("fisk", 600), grams("mel", 200, "none")]);
    expect(eaten(none)).toEqual([600, 200]);
    expect(
      buildEffectiveRecipe(none, { recipesById: new Map(), ingredientsById }).effectiveRecipe,
    ).toBe(none);
  });

  it("er ukjent når fisken mangler vekt, men prisen på melet er kjent", () => {
    const recipe = recipeOf([
      { ingredientId: "fisk", displayQuantity: 4, displayUnit: "stk", coating: { role: "coated" } },
      ...COATED.slice(1),
    ]);
    expect(eaten(recipe)).toEqual([]);
    const reasons = unresolvedWeightLines(recipe, { recipesById: new Map(), ingredientsById }).map(
      ({ reason }) => reason,
    );
    expect(reasons).toEqual([
      "missing_canonical_mass",
      "missing_coating_amount",
      "missing_coating_amount",
      "missing_coating_amount",
    ]);
    expect(
      estimateRecipePricePerServing(input(recipe)).lineItems.map((item) => item.grams),
    ).toEqual([200, 20, 200]);
  });

  it("følger med når den panerte retten er en underoppskrift", () => {
    // Hele underoppskriften (737,7 g spist) brukt én gang gir samme tall. Egen panering rundt blandes ikke inn.
    const parent = recipeOf(
      [grams("salt", 737.7, undefined, { subRecipeId: "panert" })],
      "forelder",
    );
    const result = totals(parent, [recipeOf(COATED)]);
    expect(result.protein).toBeCloseTo(73.77, 6);
    expect(result.nok).toBeCloseTo(102, 6);
    const twice = recipeOf([...parent.ingredients, ...COATED], "begge");
    expect(totals(twice, [recipeOf(COATED)]).protein).toBeCloseTo(147.54, 6);
    expect(totals(twice, [recipeOf(COATED)]).nok).toBeCloseTo(204, 6);
  });
});

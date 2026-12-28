import { describe, expect, it } from "vitest";
import type { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { recipeScoresV2 } from "./recipeScoresV2";
import { recipeHealthScoreV2 } from "./recipeHealthV2";
import { estimateRecipePricePerServing } from "./recipePrice";
import { estimateRecipeNutrientsPerServing } from "./recipeNutrients";
import { estimateRecipeEnvironmentPerServing } from "./recipeEnvironment";

/**
 * Integrasjonstest for slice 3 (ADR 0120): når `recipesById` oppgis, skal de fire skårerne flate ut
 * `subRecipeId`-linjer og produsere SAMME resultat som en oppskrift der underoppskriftens ingredienser
 * er inlinet direkte (prinsipp 8). Skala 1 (foreldreretten bruker nøyaktig én batch) gir bit-eksakt
 * sammenlignbare masser.
 */

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry" as const,
  title: "Testkilde",
  retrievedAt: "2026-06-01T00:00:00.000Z",
};

function ing(id: string, overrides: Partial<Ingredient> = {}): Ingredient {
  return {
    id,
    canonicalName: id,
    slug: id,
    category: "grønnsak",
    evidenceIds: [],
    status: "draft",
    isExampleData: false,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...overrides,
  };
}

function healthEv(
  id: string,
  ingredientId: string,
  valueUnit: string,
  value: number,
): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${valueUnit} for ${ingredientId}`,
    dimension: "health",
    value,
    valueUnit,
    valueBasis: "per_100g",
    source: SOURCE,
    confidence: 0.9,
    retrievedAt: "2026-06-01T00:00:00.000Z",
  } as EvidenceItem;
}

function envEv(id: string, ingredientId: string, valueUnit: string, value: number): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${valueUnit} for ${ingredientId}`,
    dimension: "environment",
    value,
    valueUnit,
    valueBasis: "per_kg",
    source: SOURCE,
    confidence: 0.8,
    retrievedAt: "2026-06-01T00:00:00.000Z",
  } as EvidenceItem;
}

function priceEv(id: string, ingredientId: string, nokPerKg: number): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `pris for ${ingredientId}`,
    dimension: "price",
    value: nokPerKg,
    valueUnit: "nok",
    valueBasis: "per_kg",
    source: SOURCE,
    confidence: 0.7,
    retrievedAt: "2026-06-01T00:00:00.000Z",
  } as EvidenceItem;
}

function gramLine(ingredientId: string, grams: number, extra: Record<string, unknown> = {}) {
  return {
    ingredientId,
    displayQuantity: grams,
    displayUnit: "g" as const,
    canonicalQuantity: grams,
    canonicalUnit: "g" as const,
    ...extra,
  };
}

function recipe(id: string, ingredients: unknown[], overrides: Partial<Recipe> = {}): Recipe {
  return {
    id,
    title: id,
    slug: id,
    servings: 2,
    ingredients,
    equipment: [],
    preparationSteps: [],
    cookingSteps: [],
    steps: ["Bland."],
    source: SOURCE,
    scores: [],
    tags: [],
    status: "draft",
    isExampleData: false,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...overrides,
  } as Recipe;
}

const ingredientsById = new Map<string, Ingredient>([
  ["ing-tomat", ing("ing-tomat")],
  ["ing-løk", ing("ing-løk")],
  ["ing-avokado", ing("ing-avokado")],
  ["ing-pico", ing("ing-pico")],
]);

const evidenceByIngredientId = new Map<string, EvidenceItem[]>([
  [
    "ing-tomat",
    [
      healthEv("ev-t-fiber", "ing-tomat", "g_fiber", 1.2),
      envEv("ev-t-co2", "ing-tomat", "kg_co2e", 0.4),
      priceEv("ev-t-pris", "ing-tomat", 30),
    ],
  ],
  [
    "ing-løk",
    [
      healthEv("ev-l-fiber", "ing-løk", "g_fiber", 1.8),
      envEv("ev-l-co2", "ing-løk", "kg_co2e", 0.3),
      priceEv("ev-l-pris", "ing-løk", 20),
    ],
  ],
  [
    "ing-avokado",
    [
      healthEv("ev-a-fiber", "ing-avokado", "g_fiber", 6.7),
      envEv("ev-a-co2", "ing-avokado", "kg_co2e", 2.5),
      priceEv("ev-a-pris", "ing-avokado", 80),
    ],
  ],
]);

// Underoppskrift «pico»: 100 g tomat + 100 g løk = 200 g batch.
const pico = recipe("recipe-pico", [gramLine("ing-tomat", 100), gramLine("ing-løk", 100)]);
const recipesById = new Map<string, Recipe>([["recipe-pico", pico]]);

// Foreldrerett MED underoppskrift-referanse (200 g pico = én hel batch → skala 1).
const parentWithSub = recipe("recipe-guac", [
  gramLine("ing-avokado", 300),
  gramLine("ing-pico", 200, { subRecipeId: "recipe-pico" }),
]);

// Ekvivalent FLAT oppskrift der pico-ingrediensene er inlinet direkte.
const parentInlined = recipe("recipe-guac", [
  gramLine("ing-avokado", 300),
  gramLine("ing-tomat", 100),
  gramLine("ing-løk", 100),
]);

describe("recipeScoresV2 – underoppskrift-wiring (ADR 0120 slice 3)", () => {
  it("gir samme helse/miljø-skår som den inlinede oppskriften når recipesById er oppgitt", () => {
    const withSub = recipeScoresV2(
      { recipe: parentWithSub, ingredientsById, evidenceByIngredientId, recipesById },
      { computedAt: "2026-06-02T00:00:00.000Z" },
    );
    const inlined = recipeScoresV2(
      { recipe: parentInlined, ingredientsById, evidenceByIngredientId },
      { computedAt: "2026-06-02T00:00:00.000Z" },
    );
    expect(withSub.health?.value).toBeCloseTo(inlined.health?.value ?? -1, 6);
    expect(withSub.environment?.value).toBeCloseTo(inlined.environment?.value ?? -1, 6);
    expect(withSub.massCoverage).toBeCloseTo(inlined.massCoverage, 6);
  });

  it("uten recipesById behandles subRecipeId-linjen som plassholderingrediensen (ulik dekning)", () => {
    const withoutLookup = recipeScoresV2({
      recipe: parentWithSub,
      ingredientsById,
      evidenceByIngredientId,
    });
    // pico-plassholderen har ingen bevis, men har masse (200 g) → den teller som en dekket linje uten
    // helsebevis, så profilen blir en annen enn den inlinede. Skåren finnes fortsatt (holdes ikke tilbake).
    const inlined = recipeScoresV2({
      recipe: parentInlined,
      ingredientsById,
      evidenceByIngredientId,
    });
    expect(withoutLookup.health?.value).not.toBeCloseTo(inlined.health?.value ?? -1, 3);
  });
});

describe("recipeHealthScoreV2 – underoppskrift-wiring", () => {
  it("gir samme skår som inlinet når recipesById oppgis", () => {
    const withSub = recipeHealthScoreV2(
      { recipe: parentWithSub, ingredientsById, evidenceByIngredientId, recipesById },
      { computedAt: "2026-06-02T00:00:00.000Z" },
    );
    const inlined = recipeHealthScoreV2(
      { recipe: parentInlined, ingredientsById, evidenceByIngredientId },
      { computedAt: "2026-06-02T00:00:00.000Z" },
    );
    expect(withSub?.value).toBeCloseTo(inlined?.value ?? -1, 6);
  });
});

describe("estimateRecipePricePerServing – underoppskrift-wiring", () => {
  it("gir samme kostnad som inlinet når recipesById oppgis (skala 1)", () => {
    const withSub = estimateRecipePricePerServing({
      soldFractionByFoodId: new Map(),
      recipe: parentWithSub,
      ingredientsById,
      evidenceByIngredientId,
      recipesById,
    });
    const inlined = estimateRecipePricePerServing({
      soldFractionByFoodId: new Map(),
      recipe: parentInlined,
      ingredientsById,
      evidenceByIngredientId,
    });
    expect(withSub.price?.nokPerServing).toBeCloseTo(inlined.price?.nokPerServing ?? -1, 6);
    expect(withSub.complete).toBe(inlined.complete);
  });

  it("masse-skalerer kostnaden når foreldreretten bruker en halv batch", () => {
    const half = recipe("recipe-guac", [gramLine("ing-pico", 100, { subRecipeId: "recipe-pico" })]);
    const halfPrice = estimateRecipePricePerServing({
      soldFractionByFoodId: new Map(),
      recipe: half,
      ingredientsById,
      evidenceByIngredientId,
      recipesById,
    });
    // 100 g av pico (50 g tomat @30/kg + 50 g løk @20/kg) = 1,5 + 1,0 = 2,5 kr totalt / 2 porsjoner.
    expect(halfPrice.price?.nokPerServing).toBeCloseTo(2.5 / 2, 6);
  });
});

describe("estimateRecipeEnvironmentPerServing – underoppskrift-wiring", () => {
  it("gir samme kg CO2e per porsjon som inlinet når recipesById oppgis", () => {
    const withSub = estimateRecipeEnvironmentPerServing({
      recipe: parentWithSub,
      ingredientsById,
      evidenceByIngredientId,
      recipesById,
    });
    const inlined = estimateRecipeEnvironmentPerServing({
      recipe: parentInlined,
      ingredientsById,
      evidenceByIngredientId,
    });
    expect(withSub.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(
      inlined.environmentPerServing.kg_co2e?.amountPerServing ?? -1,
      6,
    );
  });
});

describe("estimateRecipeNutrientsPerServing – underoppskrift-wiring", () => {
  it("gir samme fiber per porsjon som inlinet når recipesById oppgis", () => {
    const withSub = estimateRecipeNutrientsPerServing({
      recipe: parentWithSub,
      ingredientsById,
      evidenceByIngredientId,
      recipesById,
    });
    const inlined = estimateRecipeNutrientsPerServing({
      recipe: parentInlined,
      ingredientsById,
      evidenceByIngredientId,
    });
    expect(withSub.nutrientsPerServing.g_fiber?.gramsPerServing).toBeCloseTo(
      inlined.nutrientsPerServing.g_fiber?.gramsPerServing ?? -1,
      6,
    );
  });
});

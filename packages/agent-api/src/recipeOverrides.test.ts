import { describe, expect, it } from "vitest";
import { Recipe, RecipeOverride, type Ingredient } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import { fakePorts, KEY_FOR } from "./testPorts";

// Id-ene databasen faktisk har for speilegg og egg (lest 26.12.2026), så testen ikke bruker samme
// omregning som koden den kontrollerer.
const SPEILEGG_DB_ID = "16b0b4cc-7fa9-5c24-91c7-f35daf2da4ef";
const EGG_DB_ID = "38fd52ea-ad19-5aa5-bf4e-837188c8c055";

const EGG = {
  id: EGG_DB_ID,
  slug: "egg",
  canonicalName: "Egg",
  category: "egg",
} as unknown as Ingredient;

const recipe = Recipe.parse({
  id: SPEILEGG_DB_ID,
  slug: "speilegg",
  title: "Speilegg",
  servings: 1,
  ingredients: [{ ingredientId: EGG_DB_ID, displayQuantity: 1, displayUnit: "stk" }],
  steps: ["Stek egget."],
  tags: [],
  source: {
    id: "srcm-speilegg",
    sourceRecordId: "src-test",
    sourceType: "manual_entry",
    title: "Speilegg",
    retrievedAt: "2026-07-03T07:24:24.708Z",
    retrievalMethod: "manual",
    reliabilityTier: "medium",
  },
  status: "draft",
  isExampleData: false,
  createdAt: "2026-07-03T07:24:24.708Z",
  updatedAt: "2026-07-03T07:24:24.708Z",
});

const override = RecipeOverride.parse({
  recipeId: "recipe-speilegg",
  updatedBy: "redaktor@example.no",
  ingredients: [
    { ingredientId: "ing-mvt-egg", displayQuantity: 1, displayUnit: "stk" },
    {
      ingredientId: "ing-mvt-havsalt",
      displayQuantity: 0.25,
      displayUnit: "ts",
      canonicalQuantity: 1.25,
      canonicalUnit: "ml",
    },
  ],
});

async function getSpeilegg(listRecipeOverrides: () => Promise<RecipeOverride[]>) {
  const { ports } = fakePorts();
  const result = await dispatch(
    {
      ...ports,
      content: {
        ...ports.content,
        listRecipes: async () => [recipe],
        listIngredients: async () => [EGG],
        listRecipeOverrides,
      },
    },
    KEY_FOR.les,
    { action: "get_recipe", input: { recipe: "speilegg" } },
  );
  if (!result.ok) throw new Error(result.message);
  return result.data as Recipe & { editorOverride: Record<string, unknown> | null };
}

describe("get_recipe viser oppskriften leseren får (#649)", () => {
  it("legger på redaktørendringen, med samme ingrediens-id som ellers, og sier hva som er endret", async () => {
    const data = await getSpeilegg(async () => [override]);
    expect(data.ingredients).toHaveLength(2);
    expect(data.ingredients.map((line) => line.ingredientId)).toEqual([
      "ing-mvt-egg",
      "ing-mvt-havsalt",
    ]);
    expect(data.ingredients[1]).toMatchObject({ displayQuantity: 0.25, displayUnit: "ts" });
    expect(data.editorOverride).toMatchObject({
      changedFields: ["ingredients"],
      ingredientsBeforeOverride: [{ ingredientId: "ing-mvt-egg" }],
    });
  });

  it("viser ikke hvem redaktøren er", async () => {
    expect(JSON.stringify(await getSpeilegg(async () => [override]))).not.toContain("example.no");
  });

  it("uten redaktørendring er alt annet enn ingrediens-id-en som i databasen, og editorOverride null", async () => {
    const other = { ...override, recipeId: "recipe-tzatziki" };
    expect(await getSpeilegg(async () => [other])).toEqual({
      ...recipe,
      ingredients: [{ ...recipe.ingredients[0], ingredientId: "ing-mvt-egg" }],
      editorOverride: null,
    });
  });

  it("sier fra når redaktørendringene ikke kan leses", async () => {
    const data = await getSpeilegg(async () => {
      throw new Error("nede");
    });
    expect(data.editorOverride).toMatchObject({ unavailable: true });
    expect(data.ingredients).toHaveLength(1);
  });

  it("ingrediensen følger teksten når redaktøren har flyttet den til et annet steg", async () => {
    const step = (id: string, order: number, text: string, positions: number[]) => ({
      id,
      order,
      kind: "cook",
      text,
      ingredientRefs: positions.map((recipeIngredientPosition) => ({ recipeIngredientPosition })),
    });
    const moved = RecipeOverride.parse({
      ...override,
      presentation: {
        structuredSteps: [
          step("a", 0, "Stek egget.", []),
          step("b", 1, "Server med salt.", [0, 1]),
        ],
      },
    });
    const data = await getSpeilegg(async () => [moved]);
    const positions = data.structuredSteps!.map((s) =>
      s.ingredientRefs.map((ref) => ref.recipeIngredientPosition),
    );
    expect(positions).toEqual([[0], [1]]);
  });
});

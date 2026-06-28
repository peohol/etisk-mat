import { describe, expect, it } from "vitest";
import {
  matchRecipesByPantry,
  type MatchIngredientLike,
  type MatchRecipeLike,
} from "./recipeMatching";
import { IngredientPreferences } from "./ingredientPreferences";

const ingredientsById = new Map<string, MatchIngredientLike>([
  ["ing-havre", { id: "ing-havre", category: "korn" }],
  ["ing-gulrot", { id: "ing-gulrot", category: "grønnsak" }],
  ["ing-kjott", { id: "ing-kjott", category: "kjøtt" }],
  ["ing-tofu", { id: "ing-tofu", category: "belgfrukt" }],
  ["ing-bonner", { id: "ing-bonner", category: "belgfrukt" }],
  ["ing-salt", { id: "ing-salt", category: "krydder_urter" }],
]);

const recipes: MatchRecipeLike[] = [
  {
    id: "r-grot",
    ingredients: [
      { ingredientId: "ing-havre" },
      { ingredientId: "ing-gulrot" },
      { ingredientId: "ing-salt", optional: true },
    ],
  },
  {
    id: "r-kjottgryte",
    ingredients: [{ ingredientId: "ing-kjott" }, { ingredientId: "ing-gulrot" }],
  },
];

describe("matchRecipesByPantry", () => {
  it("rangerer høyest dekning først; valgfrie teller ikke som krav", () => {
    const result = matchRecipesByPantry({
      recipes,
      availableIngredientIds: ["ing-havre", "ing-gulrot"],
      ingredientsById,
    });
    expect(result[0]!.recipeId).toBe("r-grot");
    expect(result[0]!.coverage).toBe(1); // havre+gulrot dekket, salt er valgfri
    expect(result[0]!.missing).toEqual([]);
    const gryte = result.find((r) => r.recipeId === "r-kjottgryte")!;
    expect(gryte.coverage).toBeCloseTo(0.5, 5); // gulrot dekket, kjøtt mangler
    expect(gryte.missing).toEqual(["ing-kjott"]);
  });

  it("erstatter kjøtt med en tilgjengelig vegetarisk substitusjon (kategori-regel)", () => {
    const prefs = IngredientPreferences.parse({
      excludedCategories: ["kjøtt"],
      substitutions: [{ fromCategory: "kjøtt", toIngredientIds: ["ing-tofu", "ing-bonner"] }],
    });
    const result = matchRecipesByPantry({
      recipes,
      availableIngredientIds: ["ing-gulrot", "ing-tofu"],
      ingredientsById,
      preferences: prefs,
    });
    const gryte = result.find((r) => r.recipeId === "r-kjottgryte")!;
    expect(gryte.coverage).toBe(1);
    expect(gryte.substituted).toEqual([
      { ingredientId: "ing-kjott", withIngredientId: "ing-tofu" },
    ]);
    expect(gryte.missing).toEqual([]);
  });

  it("uten tilgjengelig erstatning teller en utelatt kategori-ingrediens som manglende", () => {
    const prefs = IngredientPreferences.parse({
      excludedCategories: ["kjøtt"],
      substitutions: [{ fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] }],
    });
    const result = matchRecipesByPantry({
      recipes,
      availableIngredientIds: ["ing-gulrot"], // ingen tofu tilgjengelig
      ingredientsById,
      preferences: prefs,
    });
    const gryte = result.find((r) => r.recipeId === "r-kjottgryte")!;
    expect(gryte.missing).toEqual(["ing-kjott"]);
    expect(gryte.coverage).toBeCloseTo(0.5, 5);
  });

  it("en utelatt ingrediens regnes ikke som tilgjengelig selv om den er i kurven", () => {
    const prefs = IngredientPreferences.parse({ excludedIngredientIds: ["ing-kjott"] });
    const result = matchRecipesByPantry({
      recipes,
      availableIngredientIds: ["ing-gulrot", "ing-kjott"],
      ingredientsById,
      preferences: prefs,
    });
    const gryte = result.find((r) => r.recipeId === "r-kjottgryte")!;
    expect(gryte.missing).toEqual(["ing-kjott"]); // utelatt + ingen substitusjon
  });

  it("velger ikke en erstatning som selv er utelatt, selv om den er tilgjengelig", () => {
    const prefs = IngredientPreferences.parse({
      excludedCategories: ["kjøtt"],
      excludedIngredientIds: ["ing-tofu"], // tofu er også utelatt
      substitutions: [{ fromCategory: "kjøtt", toIngredientIds: ["ing-tofu", "ing-bonner"] }],
    });
    const result = matchRecipesByPantry({
      recipes,
      availableIngredientIds: ["ing-gulrot", "ing-tofu", "ing-bonner"],
      ingredientsById,
      preferences: prefs,
    });
    const gryte = result.find((r) => r.recipeId === "r-kjottgryte")!;
    // Skal hoppe over utelatt tofu og bruke bønner i stedet.
    expect(gryte.substituted).toEqual([
      { ingredientId: "ing-kjott", withIngredientId: "ing-bonner" },
    ]);
  });

  it("substitusjonsregel krever nøyaktig én from-kilde", () => {
    expect(() =>
      IngredientPreferences.parse({
        substitutions: [
          { fromCategory: "kjøtt", fromIngredientId: "ing-kjott", toIngredientIds: ["ing-tofu"] },
        ],
      }),
    ).toThrow();
  });
});

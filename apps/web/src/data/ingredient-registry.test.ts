import { describe, expect, it } from "vitest";
import { isIngredientUsed, recipeUsageByStorageId } from "./ingredient-registry";

// En enkel, deterministisk resolver for testene (fixture-id → «lagrings-id») slik at vi tester selve
// opptellingen uten å avhenge av den ekte uuid-mappingen.
const resolve = (fixtureId: string) => `uuid:${fixtureId}`;

describe("recipeUsageByStorageId", () => {
  it("teller hver oppskrift én gang per ingrediens (også ved gjentatt linje)", () => {
    const recipes = [
      { ingredients: [{ ingredientId: "ing-a" }, { ingredientId: "ing-b" }] },
      { ingredients: [{ ingredientId: "ing-a" }, { ingredientId: "ing-a" }] }, // duplikat-linje
    ];

    const usage = recipeUsageByStorageId(recipes, resolve);

    expect(usage.get("uuid:ing-a")).toBe(2);
    expect(usage.get("uuid:ing-b")).toBe(1);
    expect(usage.has("uuid:ing-c")).toBe(false);
  });

  it("gir en tom oversikt når det ikke finnes oppskrifter", () => {
    expect(recipeUsageByStorageId([], resolve).size).toBe(0);
  });
});

describe("isIngredientUsed", () => {
  const recipes = [{ ingredients: [{ ingredientId: "ing-a" }] }];

  it("er sann når en oppskrift refererer ingrediensens lagrings-id", () => {
    expect(isIngredientUsed("uuid:ing-a", recipes, resolve)).toBe(true);
  });

  it("er usann når ingen oppskrift refererer ingrediensen (kan slettes)", () => {
    expect(isIngredientUsed("uuid:ing-ubrukt", recipes, resolve)).toBe(false);
  });
});

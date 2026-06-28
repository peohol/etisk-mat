import { describe, expect, it } from "vitest";
import { PlannedRecipe, ShoppingList, defaultShoppingList } from "./shoppingList";

const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TS = "2026-06-15T00:00:00.000Z";

describe("ShoppingList", () => {
  it("defaultShoppingList gir en tom liste", () => {
    const list = defaultShoppingList(USER, TS);
    expect(list).toEqual({
      userId: USER,
      plannedRecipes: [],
      checkedIngredientIds: [],
      updatedAt: TS,
    });
  });

  it("fyller standardverdier for tomme felter", () => {
    const list = ShoppingList.parse({ userId: USER, updatedAt: TS });
    expect(list.plannedRecipes).toEqual([]);
    expect(list.checkedIngredientIds).toEqual([]);
  });

  it("tar imot planlagte retter med manglende ingredienser", () => {
    const list = ShoppingList.parse({
      userId: USER,
      plannedRecipes: [
        {
          recipeId: "recipe-rod-linsegryte",
          missingIngredientIds: ["ing-mvt-gulrot"],
          addedAt: TS,
        },
      ],
      checkedIngredientIds: ["ing-mvt-gulrot"],
      updatedAt: TS,
    });
    expect(list.plannedRecipes[0]?.recipeId).toBe("recipe-rod-linsegryte");
    expect(list.plannedRecipes[0]?.missingIngredientIds).toEqual(["ing-mvt-gulrot"]);
    expect(list.checkedIngredientIds).toEqual(["ing-mvt-gulrot"]);
  });

  it("PlannedRecipe krever recipeId og addedAt", () => {
    expect(PlannedRecipe.safeParse({ missingIngredientIds: [] }).success).toBe(false);
    expect(PlannedRecipe.safeParse({ recipeId: "recipe-x", addedAt: TS }).success).toBe(true);
  });
});

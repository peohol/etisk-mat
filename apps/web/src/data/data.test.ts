import { describe, expect, it } from "vitest";
import { Ingredient, Recipe } from "@etisk-mat/domain";
// Eksempel-/seed-dataene bor i @etisk-mat/example-data (app-katalogen `@/data/ingredients` peker nå
// på de publiserte oppskriftenes ingredienser, ikke eksempeldataene – se published-ingredients.ts).
import {
  exampleIngredientAliases as ingredientAliases,
  exampleIngredients as ingredients,
} from "@etisk-mat/example-data";
import { recipes } from "./recipes";

describe("eksempeldata (seed) validerer mot domeneskjemaet", () => {
  it("har fem ingredienser, alle merket som eksempeldata", () => {
    expect(ingredients).toHaveLength(5);
    for (const ingredient of ingredients) {
      expect(() => Ingredient.parse(ingredient)).not.toThrow();
      expect(ingredient.isExampleData).toBe(true);
      // Eksempeldata skal ikke være publisert.
      expect(ingredient.status).not.toBe("published");
    }
  });

  it("har to oppskrifter med kilde, alle merket som eksempeldata", () => {
    expect(recipes).toHaveLength(2);
    for (const recipe of recipes) {
      expect(() => Recipe.parse(recipe)).not.toThrow();
      expect(recipe.isExampleData).toBe(true);
      expect(recipe.status).not.toBe("published");
      expect(recipe.source.title.length).toBeGreaterThan(0);
    }
  });

  it("alle alias peker på en kjent ingrediens", () => {
    const ids = new Set(ingredients.map((ingredient) => ingredient.id));
    for (const alias of ingredientAliases) {
      expect(ids.has(alias.ingredientId)).toBe(true);
    }
  });
});

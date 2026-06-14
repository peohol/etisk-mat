import { describe, expect, it } from "vitest";
import {
  INGREDIENT_CATEGORY_ORDER,
  publishedIngredientBySlug,
  publishedIngredients,
} from "./published-ingredients";
import { loadPublishedPipelineData } from "./published-recipes";

// Invarianten repo-eier ba om: det skal ALLTID være perfekt samsvar mellom ingrediensene i de
// publiserte oppskriftene og ingrediens-katalogen appen viser. Testen feiler hvis en publisert
// oppskrift refererer en ingrediens katalogen ikke kjenner, eller hvis katalogen inneholder en
// ingrediens som ingen publisert oppskrift bruker (f.eks. en gjenglemt testingrediens).

const publishedRecipes = loadPublishedPipelineData().recipes;
const recipeIngredientIds = new Set(
  publishedRecipes.flatMap((recipe) => recipe.ingredients.map((line) => line.ingredientId)),
);

describe("ingrediens-katalogen speiler de publiserte oppskriftene", () => {
  it("har minst én oppskrift og minst én ingrediens", () => {
    expect(publishedRecipes.length).toBeGreaterThan(0);
    expect(publishedIngredients.length).toBeGreaterThan(0);
  });

  it("inneholder hver ingrediens som brukes i en publisert oppskrift", () => {
    const catalogueIds = new Set(publishedIngredients.map((ingredient) => ingredient.id));
    for (const id of recipeIngredientIds) {
      expect(catalogueIds.has(id)).toBe(true);
    }
  });

  it("inneholder ingen ingrediens som ikke brukes i en publisert oppskrift", () => {
    for (const ingredient of publishedIngredients) {
      expect(recipeIngredientIds.has(ingredient.id)).toBe(true);
    }
  });

  it("har distinkte id-er og slugs", () => {
    const ids = publishedIngredients.map((ingredient) => ingredient.id);
    const slugs = publishedIngredients.map((ingredient) => ingredient.slug);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("er kildebelagte, ikke eksempeldata", () => {
    for (const ingredient of publishedIngredients) {
      expect(ingredient.isExampleData).toBe(false);
    }
  });

  it("er sortert på kategori (domene-rekkefølge), deretter navn", () => {
    const rank = (category: (typeof publishedIngredients)[number]["category"]) =>
      INGREDIENT_CATEGORY_ORDER.indexOf(category);
    for (let i = 1; i < publishedIngredients.length; i++) {
      const prev = publishedIngredients[i - 1]!;
      const curr = publishedIngredients[i]!;
      const order =
        rank(prev.category) - rank(curr.category) ||
        prev.canonicalName.localeCompare(curr.canonicalName, "nb");
      expect(order).toBeLessThanOrEqual(0);
    }
  });

  it("kan slås opp på slug", () => {
    for (const ingredient of publishedIngredients) {
      expect(publishedIngredientBySlug(ingredient.slug)?.id).toBe(ingredient.id);
    }
    expect(publishedIngredientBySlug("finnes-ikke")).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import {
  hasAnyExclusion,
  isRecipeExcluded,
  partitionByExclusions,
  recipeExclusionHits,
  type ExcludableRecipe,
} from "./exclusions";

const glutenEggRecipe: ExcludableRecipe = {
  allergens: ["gluten", "egg"],
  ingredientIds: ["ing-mvt-hvetemel", "ing-mvt-egg"],
};
const plainRecipe: ExcludableRecipe = {
  allergens: [],
  ingredientIds: ["ing-mvt-gulrot", "ing-mvt-potet"],
};

describe("isRecipeExcluded", () => {
  it("skjuler rett som inneholder et valgt allergen", () => {
    expect(
      isRecipeExcluded(glutenEggRecipe, {
        excludedAllergens: ["gluten"],
        excludedIngredientIds: [],
      }),
    ).toBe(true);
  });

  it("skjuler rett som inneholder en valgt ingrediens", () => {
    expect(
      isRecipeExcluded(plainRecipe, {
        excludedAllergens: [],
        excludedIngredientIds: ["ing-mvt-gulrot"],
      }),
    ).toBe(true);
  });

  it("viser rett uten treff", () => {
    expect(
      isRecipeExcluded(plainRecipe, {
        excludedAllergens: ["melk"],
        excludedIngredientIds: ["ing-x"],
      }),
    ).toBe(false);
  });

  it("viser alt når brukeren ikke har valgt noe", () => {
    expect(
      isRecipeExcluded(glutenEggRecipe, { excludedAllergens: [], excludedIngredientIds: [] }),
    ).toBe(false);
  });
});

describe("recipeExclusionHits", () => {
  it("rapporterer hvilke allergener og ingredienser som traff", () => {
    const hits = recipeExclusionHits(glutenEggRecipe, {
      excludedAllergens: ["gluten", "melk"],
      excludedIngredientIds: ["ing-mvt-egg"],
    });
    expect(hits.allergens).toEqual(["gluten"]);
    expect(hits.ingredientIds).toEqual(["ing-mvt-egg"]);
  });
});

describe("hasAnyExclusion", () => {
  it("er false uten valg, true med valg", () => {
    expect(hasAnyExclusion({ excludedAllergens: [], excludedIngredientIds: [] })).toBe(false);
    expect(hasAnyExclusion({ excludedAllergens: ["egg"], excludedIngredientIds: [] })).toBe(true);
    expect(hasAnyExclusion({ excludedAllergens: [], excludedIngredientIds: ["ing-x"] })).toBe(true);
  });
});

describe("partitionByExclusions", () => {
  it("deler i synlige og skjulte og bevarer rekkefølgen", () => {
    const { visible, hidden } = partitionByExclusions([glutenEggRecipe, plainRecipe], {
      excludedAllergens: ["gluten"],
      excludedIngredientIds: [],
    });
    expect(hidden).toEqual([glutenEggRecipe]);
    expect(visible).toEqual([plainRecipe]);
  });

  it("alt synlig når ingen utelatelser", () => {
    const { visible, hidden } = partitionByExclusions([glutenEggRecipe, plainRecipe], {
      excludedAllergens: [],
      excludedIngredientIds: [],
    });
    expect(hidden).toEqual([]);
    expect(visible).toHaveLength(2);
  });
});

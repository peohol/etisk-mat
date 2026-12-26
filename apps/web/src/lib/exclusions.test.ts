import { describe, expect, it } from "vitest";
import {
  hasAnyExclusion,
  isRecipeExcluded,
  partitionByExclusions,
  type ExcludableRecipe,
} from "./exclusions";

const glutenEggRecipe: ExcludableRecipe = {
  allergens: { certain: ["gluten", "egg"], varying: [], unknown: [] },
  ingredientIds: ["ing-mvt-hvetemel", "ing-mvt-egg"],
};
const plainRecipe: ExcludableRecipe = {
  allergens: { certain: [], varying: [], unknown: [] },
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

describe("allergener vi ikke kan utelukke (#722)", () => {
  const avoid = (allergen: "melk" | "nøtter" | "fisk") => ({
    excludedAllergens: [allergen],
    excludedIngredientIds: [],
  });

  it("en vare som varierer mellom merker, skjules for det som kan være i den, og bare det", () => {
    const withBread: ExcludableRecipe = {
      ...plainRecipe,
      allergens: {
        certain: [],
        varying: [{ name: "loff", allergens: ["melk"], text: "Noen typer loff inneholder melk." }],
        unknown: [],
      },
    };
    expect(isRecipeExcluded(withBread, avoid("melk"))).toBe(true);
    expect(isRecipeExcluded(withBread, avoid("fisk"))).toBe(false);
  });

  it("ukjent innhold er aldri trygt for noe allergen, men skjules ikke når ingen er valgt", () => {
    const unknown: ExcludableRecipe = {
      ...plainRecipe,
      allergens: { certain: [], varying: [], unknown: ["krydderblanding"] },
    };
    expect(isRecipeExcluded(unknown, avoid("fisk"))).toBe(true);
    expect(isRecipeExcluded(unknown, avoid("nøtter"))).toBe(true);
    expect(isRecipeExcluded(unknown, { excludedAllergens: [], excludedIngredientIds: [] })).toBe(
      false,
    );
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

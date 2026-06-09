import { describe, expect, it } from "vitest";
import { recipeRatingStats } from "@etisk-mat/domain";
import { recipeRatings, ratingForRecipe } from "./ratings";

describe("eksempel-ratinger", () => {
  it("er gyldige og merket som eksempeldata", () => {
    expect(recipeRatings.length).toBeGreaterThan(0);
    for (const rating of recipeRatings) {
      expect(rating.isExampleData).toBe(true);
      expect(rating.distribution).toHaveLength(5);
      expect(recipeRatingStats(rating).count).toBeGreaterThan(0);
      expect(recipeRatingStats(rating).average).toBeGreaterThanOrEqual(1);
      expect(recipeRatingStats(rating).average).toBeLessThanOrEqual(5);
    }
  });

  it("kan slås opp på oppskrifts-id", () => {
    expect(ratingForRecipe("recipe-rod-linsegryte")).toBeDefined();
    expect(ratingForRecipe("finnes-ikke")).toBeUndefined();
  });
});

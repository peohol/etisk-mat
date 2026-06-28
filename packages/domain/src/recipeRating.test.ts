import { describe, expect, it } from "vitest";
import { RecipeRating, recipeRatingStats } from "./recipeRating";

describe("RecipeRating", () => {
  it("aksepterer en gyldig fordeling", () => {
    const rating = RecipeRating.parse({
      recipeId: "recipe-1",
      distribution: [1, 2, 5, 12, 8],
      isExampleData: true,
    });
    expect(rating.distribution).toHaveLength(5);
    expect(rating.isExampleData).toBe(true);
  });

  it("avviser negative stemmetall", () => {
    expect(() =>
      RecipeRating.parse({ recipeId: "recipe-1", distribution: [0, 0, -1, 0, 0] }),
    ).toThrow();
  });

  it("avviser feil antall stjernenivåer", () => {
    expect(() =>
      RecipeRating.parse({ recipeId: "recipe-1", distribution: [1, 2, 3, 4] }),
    ).toThrow();
  });

  it("utleder antall og gjennomsnitt", () => {
    const stats = recipeRatingStats({ distribution: [1, 2, 5, 12, 8] });
    expect(stats.count).toBe(28);
    expect(stats.average).toBeCloseTo((1 * 1 + 2 * 2 + 3 * 5 + 4 * 12 + 5 * 8) / 28, 5);
  });

  it("gir 0 i gjennomsnitt uten stemmer", () => {
    expect(recipeRatingStats({ distribution: [0, 0, 0, 0, 0] })).toEqual({ count: 0, average: 0 });
  });
});

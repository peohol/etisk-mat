import { describe, expect, it } from "vitest";
import type { Score } from "@etisk-mat/domain";
import { sortMetric, type RecipeListItem } from "./RecipesList";

function score(dimension: string, value: number, confidence = 0.5): Score {
  return { dimension, value, confidence } as unknown as Score;
}

function item(partial: Partial<RecipeListItem>): RecipeListItem {
  return {
    slug: "r",
    title: "R",
    servings: 4,
    energyPerServingKcal: null,
    tags: [],
    scores: [],
    dietChips: [],
    healthValue: null,
    healthKind: "unscored",
    hasNutrition: false,
    searchText: "",
    ...partial,
  };
}

describe("sortMetric", () => {
  it("pris bruker hovedtallet, skalert med kcal-målet", () => {
    const it1 = item({ pricePerServingNok: 10, energyPerServingKcal: 500 });
    expect(sortMetric(it1, "price", null)).toBe(10);
    // Mål 1000 kcal mot naturlig 500 → faktor 2 → 20 kr.
    expect(sortMetric(it1, "price", 1000)).toBe(20);
    // Uten energigrunnlag kan vi ikke skalere → uendret.
    const it2 = item({ pricePerServingNok: 10, energyPerServingKcal: null });
    expect(sortMetric(it2, "price", 1000)).toBe(10);
  });

  it("ratio = skår per krone (mer er bedre)", () => {
    const it1 = item({ pricePerServingNok: 10, scores: [score("health", 80)] });
    expect(sortMetric(it1, "ratio-health", null)).toBeCloseTo(8, 6);
  });

  it("ratio er null når skår eller pris mangler", () => {
    expect(sortMetric(item({ scores: [score("health", 80)] }), "ratio-health", null)).toBeNull();
    expect(sortMetric(item({ pricePerServingNok: 10 }), "ratio-health", null)).toBeNull();
  });

  it("rating krever minst én stemme", () => {
    expect(sortMetric(item({ rating: { average: 4, count: 0 } }), "rating", null)).toBeNull();
    expect(sortMetric(item({ rating: { average: 4, count: 3 } }), "rating", null)).toBe(4);
  });

  it("skår-nøkler leser dimensjonens verdi", () => {
    const it1 = item({ scores: [score("environment", 55), score("ethics", 70)] });
    expect(sortMetric(it1, "environment", null)).toBe(55);
    expect(sortMetric(it1, "ethics", null)).toBe(70);
    expect(sortMetric(it1, "health", null)).toBeNull();
  });
});

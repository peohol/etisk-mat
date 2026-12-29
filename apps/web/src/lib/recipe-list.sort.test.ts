import { describe, expect, it } from "vitest";
import type { Score } from "@etisk-mat/domain";
import { sortMetric, sortRecipes, type RecipeListItem } from "./recipe-list";

// Fasitverdiene er regnet for hånd fra de viste reglene: pris rundes til to gjeldende siffer med
// nærmeste 5 på det andre (format-price.ts), skår vises som helt tall («~72»), og foreløpig =
// confidence < 0,2.

function score(dimension: string, value: number, confidence = 0.5): Score {
  return { dimension, value, confidence } as unknown as Score;
}

function item(partial: Partial<RecipeListItem>): RecipeListItem {
  return {
    id: "r",
    slug: partial.title ?? "r",
    title: "R",
    servings: 4,
    energyPerServingKcal: null,
    scores: [],
    diet: null,
    dietChips: [],
    searchText: "",
    ingredientIds: [],
    allergens: { certain: [], varying: [], unknown: [] },
    ...partial,
  };
}

const titles = (list: RecipeListItem[]) => list.map((r) => r.title);

describe("sortMetric", () => {
  it("pris bruker det viste, avrundede tallet, skalert med kcal-målet", () => {
    const it1 = item({ pricePerServingNok: 19, energyPerServingKcal: 500 });
    // 19 kr vises som «ca. 20 kr».
    expect(sortMetric(it1, "price", null)).toEqual({ value: 20, preliminary: false });
    // Mål 1000 kcal mot naturlig 500 → faktor 2 → 38 kr → vises «ca. 40 kr».
    expect(sortMetric(it1, "price", 1000)?.value).toBe(40);
    // Uten energigrunnlag kan vi ikke skalere → uendret.
    const it2 = item({ pricePerServingNok: 19, energyPerServingKcal: null });
    expect(sortMetric(it2, "price", 1000)?.value).toBe(20);
  });

  it("pris med spenn sorteres på midten av de viste endene", () => {
    // 4,2–9,8 kr vises som «ca. 4—10 kr» → midten 7.
    const ranged = item({ pricePerServingNok: 6, priceRangeLowNok: 4.2, priceRangeHighNok: 9.8 });
    expect(sortMetric(ranged, "price", null)?.value).toBe(7);
  });

  it("skår bruker tallet slik det vises og merker foreløpige", () => {
    const it1 = item({ scores: [score("environment", 55.4), score("ethics", 70.6, 0.1)] });
    expect(sortMetric(it1, "environment", null)).toEqual({ value: 55, preliminary: false });
    expect(sortMetric(it1, "ethics", null)).toEqual({ value: 71, preliminary: true });
    expect(sortMetric(it1, "health", null)).toBeNull();
  });

  it("ratio = vist skår per vist krone, rundet til to gjeldende siffer", () => {
    // 80 / 10 kr = 8.
    const it1 = item({ pricePerServingNok: 10, scores: [score("health", 80)] });
    expect(sortMetric(it1, "ratio-health", null)).toEqual({ value: 8, preliminary: false });
    // 81 / 25 kr = 3,24 → 3,2.
    const it2 = item({ pricePerServingNok: 24, scores: [score("health", 81, 0.1)] });
    expect(sortMetric(it2, "ratio-health", null)).toEqual({ value: 3.2, preliminary: true });
  });

  it("sorterer på dyrevelferd, og holder retter uten vurdering utenfor", () => {
    const scored = item({ pricePerServingNok: 10, scores: [score("welfare", 61.8)] });
    expect(sortMetric(scored, "welfare", null)).toEqual({ value: 62, preliminary: false });
    // 62 / 10 kr = 6,2.
    expect(sortMetric(scored, "ratio-welfare", null)?.value).toBe(6.2);
    // Uvurdert er ukjent, ikke dårlig: nederst begge veier.
    const list = [
      item({ title: "Uvurdert" }),
      item({ title: "Egg", scores: [score("welfare", 62)] }),
      item({ title: "Vegansk", scores: [score("welfare", 100)] }),
    ];
    expect(titles(sortRecipes(list, "welfare", "desc", null))).toEqual([
      "Vegansk",
      "Egg",
      "Uvurdert",
    ]);
    expect(titles(sortRecipes(list, "welfare", "asc", null))).toEqual([
      "Egg",
      "Vegansk",
      "Uvurdert",
    ]);
  });

  it("ratio er null når skår eller pris mangler", () => {
    expect(sortMetric(item({ scores: [score("health", 80)] }), "ratio-health", null)).toBeNull();
    expect(sortMetric(item({ pricePerServingNok: 10 }), "ratio-health", null)).toBeNull();
  });

  it("rating krever minst én stemme og bruker snittet slik det vises", () => {
    expect(sortMetric(item({ rating: { average: 4, count: 0 } }), "rating", null)).toBeNull();
    expect(sortMetric(item({ rating: { average: 4.04, count: 3 } }), "rating", null)?.value).toBe(
      4,
    );
  });
});

describe("sortRecipes", () => {
  it("like viste priser gir samme rang, ordnet etter tittel", () => {
    // 21 og 19 kr vises begge som «ca. 20 kr»; 23 kr vises som «ca. 25 kr».
    const list = [
      item({ title: "Cæsar", pricePerServingNok: 23 }),
      item({ title: "Bønnesuppe", pricePerServingNok: 21 }),
      item({ title: "Ananas", pricePerServingNok: 19 }),
    ];
    expect(titles(sortRecipes(list, "price", "asc", null))).toEqual([
      "Ananas",
      "Bønnesuppe",
      "Cæsar",
    ]);
    // Motsatt retning snur bare det som er ulikt; like verdier står fortsatt alfabetisk.
    expect(titles(sortRecipes(list, "price", "desc", null))).toEqual([
      "Cæsar",
      "Ananas",
      "Bønnesuppe",
    ]);
  });

  it("like viste skårer gir samme rang uavhengig av inndatarekkefølge", () => {
    // 71,4 og 70,6 vises begge som «~71».
    const a = item({ title: "Ærtesuppe", scores: [score("health", 71.4)] });
    const b = item({ title: "Linsesuppe", scores: [score("health", 70.6)] });
    const c = item({ title: "Zucchini", scores: [score("health", 72)] });
    for (const list of [
      [a, b, c],
      [c, b, a],
      [b, a, c],
    ]) {
      expect(titles(sortRecipes(list, "health", "desc", null))).toEqual([
        "Zucchini",
        "Linsesuppe",
        "Ærtesuppe",
      ]);
    }
  });

  it("foreløpige og manglende havner etter sikre i begge retninger", () => {
    const list = [
      item({ title: "Mangler" }),
      item({ title: "Foreløpig høy", scores: [score("health", 95, 0.1)] }),
      item({ title: "Sikker lav", scores: [score("health", 30)] }),
      item({ title: "Sikker høy", scores: [score("health", 80)] }),
    ];
    expect(titles(sortRecipes(list, "health", "desc", null))).toEqual([
      "Sikker høy",
      "Sikker lav",
      "Foreløpig høy",
      "Mangler",
    ]);
    expect(titles(sortRecipes(list, "health", "asc", null))).toEqual([
      "Sikker lav",
      "Sikker høy",
      "Foreløpig høy",
      "Mangler",
    ]);
  });

  it("manglende pris havner bakerst også ved lav-til-høy", () => {
    const list = [
      item({ title: "Uten pris" }),
      item({ title: "Med pris", pricePerServingNok: 50 }),
    ];
    expect(titles(sortRecipes(list, "price", "asc", null))).toEqual(["Med pris", "Uten pris"]);
  });

  it("skår per krone rangerer ikke på forskjeller under avrundingen", () => {
    // 80/25 = 3,2 og 81/25 = 3,24 → 3,2: lik rang.
    const list = [
      item({ title: "B", pricePerServingNok: 25, scores: [score("ethics", 81)] }),
      item({ title: "A", pricePerServingNok: 25, scores: [score("ethics", 80)] }),
    ];
    expect(titles(sortRecipes(list, "ratio-ethics", "desc", null))).toEqual(["A", "B"]);
  });

  it("relevans beholder rekkefølgen", () => {
    const list = [item({ title: "B" }), item({ title: "A" })];
    expect(sortRecipes(list, "relevance", "desc", null)).toBe(list);
  });
});

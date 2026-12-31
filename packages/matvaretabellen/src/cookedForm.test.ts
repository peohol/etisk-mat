import { describe, expect, it } from "vitest";
import {
  cookedFormFor,
  cookedFormOf,
  cookedFormTable,
  DRY_AND_COOKED_FOODS,
  COOKED_FORM_FOOD_IDS,
} from "./cookedForm";
import { buildCaloriesTable } from "./caloriesTable";

describe("kokt til tørr vare (#932)", () => {
  it("følger kildetallene, regnet for hånd", () => {
    // Ris 111 kcal kokt og 343 tørr, pasta 133 og 347. FAO: 0,73 og 0,59 g/ml.
    expect(cookedFormFor("05.212")?.dryFraction).toBeCloseTo(0.3236, 4);
    expect(cookedFormFor("05.212")?.densityGramPerMl).toBe(0.73);
    expect(cookedFormFor("05.016")?.dryFraction).toBeCloseTo(0.3833, 4);
    expect(cookedFormFor("05.016")?.densityGramPerMl).toBe(0.59);
  });

  it("alle parene er en tørr vare og den samme varen kokt", () => {
    for (const pair of DRY_AND_COOKED_FOODS) {
      expect(cookedFormTable.foods[pair.dryFoodId]?.foodName).toMatch(/, tørr$/);
      expect(cookedFormTable.foods[pair.cookedFoodId]?.foodName).toMatch(/, kokt( med salt)?$/);
      // Ris og pasta veier 2,5–3,2 ganger så mye kokt.
      const { dryFraction } = cookedFormOf(pair);
      expect(1 / dryFraction).toBeGreaterThan(2.5);
      expect(1 / dryFraction).toBeLessThan(3.2);
    }
  });

  it("gir ingenting for en matvare uten par, heller ikke for den kokte", () => {
    expect(cookedFormFor("05.289")).toBeUndefined();
    expect(cookedFormFor("06.042")).toBeUndefined();
  });

  it("stopper når kilden mangler en matvare", () => {
    expect(() =>
      buildCaloriesTable([], "2026-12-28T00:00:00.000Z", COOKED_FORM_FOOD_IDS),
    ).toThrow();
    const pair = { dryFoodId: "05.212", cookedFoodId: "05.999", faoFoodName: "Rice, boiled" };
    expect(() => cookedFormOf(pair)).toThrow();
  });
});

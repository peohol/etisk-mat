import { describe, expect, it } from "vitest";
import { MEAL_SIDES, type MealSideId } from "@etisk-mat/domain";
import { mealSideTable, servedWithKcal } from "./mealSides";

describe("energien i det en rett spises med", () => {
  it("er kjent for alt tilbehøret i tabellen", () => {
    for (const side of Object.keys(MEAL_SIDES) as MealSideId[])
      expect(servedWithKcal([{ side, inSource: false }]).all).toBeGreaterThan(0);
  });

  it("summerer den vanlige porsjonen, eller den som er oppgitt", () => {
    const per100 = (side: MealSideId) => mealSideTable.foods[MEAL_SIDES[side].foodId]!.calories;
    const [rice, bread] = [per100("ris").quantity, per100("brod").quantity];
    expect(
      servedWithKcal([
        { side: "ris", inSource: true },
        { side: "brod", grams: 40, inSource: false },
      ]).all,
    ).toBeCloseTo(1.6 * rice + 0.4 * bread, 6);
    expect(servedWithKcal(undefined)).toEqual({ needed: 0, all: 0 });
  });

  it("skiller det retten trenger fra det som bare anbefales, også i eldre data", () => {
    const rice = { side: "ris", inSource: false } as const;
    const recommended = { side: "brokkoli", inSource: false, purpose: "ernaering" } as const;
    const { needed, all } = servedWithKcal([rice, recommended]);
    expect(needed).toBe(servedWithKcal([rice]).all);
    expect(all).toBeGreaterThan(needed);
    // Sirup fyller ingen del av måltidet, men hører til pannekakene.
    const syrup = servedWithKcal([{ side: "sott_palegg", inSource: false }]);
    expect(syrup.needed).toBe(syrup.all);
  });

  it("regner ikke med alternativene", () => {
    const rice = { side: "ris", inSource: false } as const;
    expect(servedWithKcal([rice, { side: "brod", inSource: false, alternative: true }])).toEqual(
      servedWithKcal([rice]),
    );
  });
});

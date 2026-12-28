import { describe, expect, it } from "vitest";
import {
  addDays,
  assumedCookingDate,
  canHaveCookedOn,
  canPlanOn,
  datesFrom,
  DEFAULT_MEAL,
  MealId,
} from "./mealCalendar";

const TODAY = "2026-12-28";

describe("måltidskalenderen", () => {
  it("regner dager over årsskifte, skuddår og sommertid", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
    expect(datesFrom("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("planlegger fra i dag og ett år frem", () => {
    expect(canPlanOn(TODAY, TODAY)).toBe(true);
    expect(canPlanOn("2026-12-27", TODAY)).toBe(false);
    expect(canPlanOn("2027-12-28", TODAY)).toBe(true);
    expect(canPlanOn("2027-12-29", TODAY)).toBe(false);
  });

  it("registrerer aldri en rett som laget frem i tid", () => {
    expect(canHaveCookedOn(TODAY, TODAY)).toBe(true);
    expect(canHaveCookedOn("2026-12-29", TODAY)).toBe(false);
    expect(canHaveCookedOn("2026-11-27", TODAY)).toBe(true);
    expect(canHaveCookedOn("2026-11-26", TODAY)).toBe(false);
  });

  it("regner en gammel rett som laget dagen den var planlagt", () => {
    expect(assumedCookingDate("2026-12-26", TODAY)).toBe("2026-12-26");
    expect(assumedCookingDate(TODAY, TODAY)).toBe(TODAY);
    expect(assumedCookingDate("2026-12-31", TODAY)).toBe(TODAY);
  });

  it("bruker et måltid oppskriftene har", () => {
    expect(MealId.options).toContain(DEFAULT_MEAL);
  });
});

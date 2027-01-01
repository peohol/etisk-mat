import { describe, expect, it } from "vitest";
import {
  addDays,
  assumedCookingDate,
  canHaveCookedOn,
  canMoveTo,
  canPlanOn,
  datesFrom,
  DEFAULT_MEAL,
  feedbackKey,
  MealId,
  movesWhenCooked,
  reversedMoves,
  swapPartner,
  type PlannedDish,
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

describe("å flytte og bytte dag", () => {
  const TUESDAY = "2026-12-29";
  const THURSDAY = "2026-12-31";
  const dish = (id: string, date: string, change: Partial<PlannedDish> = {}): PlannedDish => ({
    id,
    date,
    meal: "middag",
    recipeId: `rec-${id}`,
    locked: false,
    cooked: null,
    portions: { servings: null, eating: null, leftovers: [] },
    sides: null,
    leftoversOf: null,
    ...change,
  });
  const cooked = { id: "c", on: TUESDAY, used: 0, feedback: null };
  const leftoversOf = { dishId: "gryte", date: TODAY, cooked: null, eaten: null };
  const pizza = dish("pizza", THURSDAY);
  const soup = dish("suppe", TUESDAY);

  it("bytter torsdagens rett med tirsdagens når den lages på tirsdag, og kan angre", () => {
    const moves = movesWhenCooked(pizza, TUESDAY, [soup]);
    expect(moves).toEqual([
      { id: "pizza", recipeId: "rec-pizza", from: THURSDAY, to: TUESDAY },
      { id: "suppe", recipeId: "rec-suppe", from: TUESDAY, to: THURSDAY },
    ]);
    expect(reversedMoves(moves)).toEqual([
      { id: "pizza", recipeId: "rec-pizza", from: TUESDAY, to: THURSDAY },
      { id: "suppe", recipeId: "rec-suppe", from: THURSDAY, to: TUESDAY },
    ]);
  });

  it.each<[string, PlannedDish[]]>([
    ["dagen er tom", []],
    ["retten der er låst", [dish("suppe", TUESDAY, { locked: true })]],
    ["retten der er laget", [dish("suppe", TUESDAY, { cooked })]],
    ["det ligger to retter der", [soup, dish("salat", TUESDAY)]],
    ["det ligger rester der", [dish("rester", TUESDAY, { leftoversOf })]],
    ["det bare ligger en frokost der", [dish("graut", TUESDAY, { meal: "frokost" })]],
  ])("flytter bare retten selv når %s", (_, ofTheDay) => {
    expect(movesWhenCooked(pizza, TUESDAY, ofTheDay)).toEqual([
      { id: "pizza", recipeId: "rec-pizza", from: THURSDAY, to: TUESDAY },
    ]);
  });

  it("lar en låst rett ligge, og en rett som lages på dagen sin eller senere", () => {
    expect(movesWhenCooked({ ...pizza, locked: true }, TUESDAY, [soup])).toEqual([]);
    expect(movesWhenCooked(pizza, THURSDAY, [])).toEqual([]);
    expect(movesWhenCooked(pizza, "2027-01-01", [])).toEqual([]);
  });

  it("bytter aldri bort dagen til restene", () => {
    expect(swapPartner(dish("rester", THURSDAY, { leftoversOf }), [soup])).toBeNull();
  });

  it("flytter ikke til en dag som alt har samme rett", () => {
    const same = dish("annen", TUESDAY, { recipeId: pizza.recipeId });
    expect(movesWhenCooked(pizza, TUESDAY, [same])).toEqual([]);
    expect(swapPartner(pizza, [same])).toBeNull();
  });

  it("tillater dager som har vært, så en flytting kan angres", () => {
    expect(canMoveTo("2026-12-27", TODAY)).toBe(true);
    expect(canMoveTo("2026-11-26", TODAY)).toBe(false);
    expect(canMoveTo("2027-12-29", TODAY)).toBe(false);
  });
});

describe("notatet etter matlagingen", () => {
  const saved = { minutes: 30, difficulty: null, taste: null, version: "v1" };

  it("starter på nytt når retten er registrert på nytt, endret eller tømt", () => {
    const keys = [
      feedbackKey("matlaging-1", null),
      feedbackKey("matlaging-1", saved),
      feedbackKey("matlaging-1", { ...saved, version: "v2" }),
      feedbackKey("matlaging-2", null),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});

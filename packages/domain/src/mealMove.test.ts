import { describe, expect, it } from "vitest";
import type { PlannedDish } from "./mealCalendar";
import { canBeMoved, moveToDay, withMoves } from "./mealMove";

const [YESTERDAY, MONDAY, TUESDAY, FRIDAY, SATURDAY] = [
  "2026-12-27",
  "2026-12-28",
  "2026-12-29",
  "2027-01-01",
  "2027-01-02",
];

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
const cooked = { id: "c", on: MONDAY, used: 0, feedback: null };
const pizza = dish("pizza", MONDAY);
const soup = dish("suppe", TUESDAY);

describe("å legge en rett på en annen dag", () => {
  it("bytter dag med den ene retten som ligger der", () => {
    const change = moveToDay(pizza, TUESDAY, [pizza, soup], MONDAY)!;
    expect(change.partner?.id).toBe("suppe");
    expect(withMoves([pizza, soup], change.moves).map(({ id, date }) => [id, date])).toEqual([
      ["pizza", TUESDAY],
      ["suppe", MONDAY],
    ]);
  });

  it("legger den til når dagen er tom, retten der er låst, eller den kommer fra en dag som har vært", () => {
    for (const [moved, others] of [
      [pizza, []],
      [pizza, [dish("suppe", TUESDAY, { locked: true })]],
      [dish("pizza", YESTERDAY), [soup]],
    ] as const) {
      const change = moveToDay(moved, TUESDAY, others, MONDAY);
      expect(change).toMatchObject({ partner: null, moves: [{ id: "pizza", to: TUESDAY }] });
    }
  });

  it("går ikke til samme dag, til en dag som har vært, eller der retten ligger fra før", () => {
    expect(moveToDay(pizza, MONDAY, [], MONDAY)).toBeNull();
    expect(moveToDay(pizza, YESTERDAY, [], MONDAY)).toBeNull();
    const same = dish("samme", TUESDAY, { recipeId: pizza.recipeId });
    expect(moveToDay(pizza, TUESDAY, [same], MONDAY)).toBeNull();
  });

  it("flytter aldri det som er låst, laget eller spist", () => {
    const leftoversOf = { dishId: "gryte", date: MONDAY, cooked, eaten: cooked };
    for (const change of [{ locked: true }, { cooked }, { leftoversOf }]) {
      const fixed = dish("gryte", MONDAY, change);
      expect(canBeMoved(fixed)).toBe(false);
      expect(moveToDay(fixed, TUESDAY, [], MONDAY)).toBeNull();
    }
  });

  it("holder restene innenfor fire dager etter at retten lages, og lar dem aldri bytte dag", () => {
    const leftoversOf = { dishId: "gryte", date: MONDAY, cooked: null, eaten: null };
    const rest = dish("rester", TUESDAY, { leftoversOf });
    expect(moveToDay(rest, FRIDAY, [dish("suppe", FRIDAY)], MONDAY)).toMatchObject({
      partner: null,
    });
    expect(moveToDay(rest, SATURDAY, [], MONDAY)).toBeNull();
    expect(moveToDay(rest, MONDAY, [], MONDAY)).toBeNull();
  });
});

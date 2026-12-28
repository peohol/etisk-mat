import { describe, expect, it } from "vitest";
import type { Portions } from "./mealCalendar";
import {
  cookingDay,
  fitLeftovers,
  leftoverDays,
  leftoverServings,
  leftoverTiming,
  portionsAddUp,
  unplacedLeftovers,
  usableLeftovers,
} from "./mealPortions";

const SUNDAY = "2026-12-27";
const WEDNESDAY = "2026-12-30";
/** Eksempelet fra planen: seks porsjoner, tre på søndag og tre på onsdag. */
const SIX: Portions = {
  servings: 6,
  eating: 3,
  leftovers: [{ date: WEDNESDAY, servings: 3 }],
};
const UNKNOWN: Portions = { servings: null, eating: null, leftovers: [] };

describe("rester", () => {
  // Fasit: tabellen for «Tilberedt rest» i docs/product/holdbarhet-og-oppbevaring.md (dag 2 og dag 4).
  it.each([
    [SUNDAY, "before"],
    ["2026-12-28", "fine"],
    ["2026-12-29", "fine"],
    [WEDNESDAY, "check"],
    ["2026-12-31", "check"],
    ["2027-01-01", "late"],
  ])("av en rett fra søndag passer %s: %s", (date, timing) => {
    expect(leftoverTiming(SUNDAY, date)).toBe(timing);
  });

  it("kan legges på de fire neste dagene", () => {
    expect(leftoverDays(SUNDAY)).toEqual(["2026-12-28", "2026-12-29", WEDNESDAY, "2026-12-31"]);
  });

  it("er det som er laget, minus det som er spist og brukt", () => {
    expect(leftoverServings(SIX)).toBe(3);
    expect(leftoverServings(SIX, 3)).toBe(0);
    expect(unplacedLeftovers(SIX)).toBe(0);
    expect(unplacedLeftovers({ ...SIX, servings: 8 })).toBe(2);
  });

  it("er ukjent når vi ikke vet hva som er laget eller spist, og foreslås da ikke", () => {
    expect(leftoverServings(UNKNOWN)).toBeNull();
    expect(leftoverServings({ servings: 6, eating: null })).toBeNull();
    expect(unplacedLeftovers({ ...UNKNOWN, servings: 6 })).toBe(0);
  });

  it("foreslås bare når retten er laget, og til og med dag fire", () => {
    const dish = {
      portions: { ...SIX, leftovers: [] },
      cooked: { id: "c", on: SUNDAY, used: 1, feedback: null },
    };
    expect(usableLeftovers(dish, "2026-12-31")).toBe(2);
    expect(usableLeftovers(dish, "2027-01-01")).toBe(0);
    expect(usableLeftovers(dish, SUNDAY)).toBe(0);
    expect(usableLeftovers({ ...dish, cooked: null }, WEDNESDAY)).toBe(0);
  });

  it("tas fra den siste dagen når det blir færre", () => {
    const meals = [
      { date: "2026-12-28", servings: 2 },
      { date: WEDNESDAY, servings: 2 },
    ];
    expect(fitLeftovers(meals, 3)).toEqual([meals[0], { date: WEDNESDAY, servings: 1 }]);
    expect(fitLeftovers(meals, 2)).toEqual([meals[0]]);
    expect(fitLeftovers(meals, 9)).toEqual(meals);
  });
});

describe("porsjonene", () => {
  it("går opp når det ikke spises mer enn det lages", () => {
    expect(portionsAddUp(SIX)).toBe(true);
    expect(portionsAddUp(SIX, 1)).toBe(false);
    expect(portionsAddUp({ ...SIX, eating: 4 })).toBe(false);
    expect(portionsAddUp(UNKNOWN)).toBe(true);
    expect(portionsAddUp({ ...UNKNOWN, leftovers: SIX.leftovers })).toBe(false);
  });

  it("hører til dagen retten ble laget, ikke dagen den var planlagt", () => {
    expect(cookingDay({ date: WEDNESDAY, cooked: null })).toBe(WEDNESDAY);
    expect(cookingDay({ date: WEDNESDAY, cooked: { on: SUNDAY } })).toBe(SUNDAY);
  });
});

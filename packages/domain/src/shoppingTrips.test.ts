import { describe, expect, it } from "vitest";
import {
  isoWeekday,
  purchased,
  shoppingTrips,
  ShoppingWeekdays,
  SHOPPING_HORIZON_DAYS,
} from "./shoppingTrips";
import { addDays, datesFrom } from "./mealCalendar";

// 2026-12-31 er en torsdag.
const TODAY = "2026-12-31";
const [WEDNESDAY, THURSDAY, SATURDAY] = [3, 4, 6];

describe("handleturene", () => {
  it("er én uke når brukeren ikke har handledager", () => {
    expect(shoppingTrips(TODAY, [])).toEqual([
      { from: "2026-12-31", to: "2027-01-06", shoppingDay: false },
    ]);
  });

  it("skiller dagene før neste handledag fra handledagen", () => {
    expect(shoppingTrips(TODAY, [SATURDAY])).toEqual([
      { from: "2026-12-31", to: "2027-01-01", shoppingDay: false },
      { from: "2027-01-02", to: "2027-01-08", shoppingDay: true },
    ]);
  });

  it("deler uka mellom handledagene, også når i dag er en av dem", () => {
    expect(shoppingTrips(TODAY, [WEDNESDAY, THURSDAY, SATURDAY])).toEqual([
      { from: "2026-12-31", to: "2027-01-01", shoppingDay: true },
      { from: "2027-01-02", to: "2027-01-05", shoppingDay: true },
      { from: "2027-01-06", to: "2027-01-06", shoppingDay: true },
    ]);
  });

  it("dekker hver dag nøyaktig én gang, innenfor det som hentes", () => {
    for (const today of datesFrom(TODAY, 7)) {
      for (let set = 0; set < 128; set += 1) {
        const weekdays = [1, 2, 3, 4, 5, 6, 7].filter((day) => set & (1 << (day - 1)));
        const trips = shoppingTrips(today, weekdays);
        expect(trips[0]!.from).toBe(today);
        trips.slice(1).forEach(({ from }, i) => expect(from).toBe(addDays(trips[i]!.to, 1)));
        expect(trips.at(-1)!.to <= addDays(today, SHOPPING_HORIZON_DAYS - 1)).toBe(true);
      }
    }
  });

  it("kjenner ukedagene og avviser andre tall", () => {
    expect([isoWeekday(TODAY), isoWeekday("2027-01-03")]).toEqual([4, 7]);
    expect(ShoppingWeekdays.parse([6, 3, 6])).toEqual([3, 6]);
    expect(ShoppingWeekdays.safeParse([0]).success).toBe(false);
  });
});

describe("kryss på handlelista", () => {
  const need = (dishId: string, grams: number | null) => ({ dishId, ingredientId: "løk", grams });

  it("gjelder retten det ble satt for", () => {
    // To retter trenger 200 g og 150 g løk. Begge er krysset av, og så kommer en tredje med 100 g.
    const bought = [need("a", 200), need("b", 150)];
    expect(purchased([need("a", 200), need("b", 150)], bought)).toEqual({
      covered: true,
      grams: 350,
    });
    expect(purchased([need("b", 150)], bought)).toEqual({ covered: true, grams: 150 });
    expect(purchased([need("a", 200), need("b", 150), need("c", 100)], bought)).toEqual({
      covered: false,
      grams: 350,
    });
  });

  it("dekker ikke mer enn det som ble krysset av", () => {
    expect(purchased([need("a", 300)], [need("a", 200)])).toEqual({ covered: false, grams: 200 });
    expect(purchased([need("a", 100)], [need("a", 200)])).toEqual({ covered: true, grams: 100 });
    // 201 g mot 200 g er samme tall på lista.
    expect(purchased([need("a", 201)], [need("a", 200)]).covered).toBe(true);
  });

  it("godtar et kryss uten mengde bare når det ikke trengs noen mengde", () => {
    expect(purchased([need("a", null)], [need("a", null)]).covered).toBe(true);
    expect(purchased([need("a", null)], [need("a", 50)]).covered).toBe(true);
    expect(purchased([need("a", 50)], [need("a", null)]).covered).toBe(false);
    expect(purchased([], []).covered).toBe(false);
  });
});

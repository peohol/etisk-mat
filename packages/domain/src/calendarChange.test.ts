import { describe, expect, it } from "vitest";
import { CalendarChange, calendarChangeProblems } from "./calendarChange";
import type { PlannedDish } from "./mealCalendar";

// 2027-01-04 er en mandag.
const [TODAY, TUESDAY, WEDNESDAY, FRIDAY] = [
  "2027-01-04",
  "2027-01-05",
  "2027-01-06",
  "2027-01-08",
];
const idOf = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [FISH, LEFTOVERS, PIZZA, SOUP] = [idOf(1), idOf(2), idOf(3), idOf(4)];

const dish = (
  id: string,
  date: string,
  recipeId: string,
  rest: Partial<PlannedDish> = {},
): PlannedDish => ({
  id,
  date,
  meal: "middag",
  recipeId,
  locked: false,
  cooked: null,
  portions: { servings: null, eating: null, leftovers: [] },
  sides: null,
  leftoversOf: null,
  ...rest,
});
const PLANNED = [
  dish(FISH, TODAY, "fisk"),
  dish(LEFTOVERS, WEDNESDAY, "fisk", {
    leftoversOf: { dishId: FISH, date: TODAY, cooked: null, eaten: null },
  }),
  dish(PIZZA, FRIDAY, "pizza", { locked: true }),
  dish(SOUP, TUESDAY, "suppe"),
];
const COOKED = { id: idOf(9), on: TODAY, used: 0, feedback: null };

const problems = (changes: CalendarChange[], planned = PLANNED, allowSharedDays = false) =>
  calendarChangeProblems(planned, changes, { meal: "middag", today: TODAY, allowSharedDays }).map(
    ({ code }) => code,
  );

describe("endringer i kalenderen", () => {
  it("lar to retter bytte dag, og legger inn på en dag som blir ledig", () => {
    expect(
      problems([
        { do: "move", dishId: FISH, date: TUESDAY },
        { do: "move", dishId: SOUP, date: TODAY },
      ]),
    ).toEqual([]);
    expect(
      problems([
        { do: "remove", dishId: SOUP },
        { do: "add", date: TUESDAY, recipeId: "gryte" },
      ]),
    ).toEqual([]);
  });

  it("sier fra når en dag får to middager, med mindre brukeren har bedt om det", () => {
    const add: CalendarChange = { do: "add", date: TUESDAY, recipeId: "gryte" };
    expect(problems([add])).toEqual(["day_taken"]);
    expect(problems([add], PLANNED, true)).toEqual([]);
    // Rester er ikke en ny middag, og en dag som alt har to, kan få den ene byttet.
    expect(problems([{ do: "add", date: WEDNESDAY, recipeId: "gryte" }])).toEqual([]);
    const two = [...PLANNED, dish(idOf(5), TUESDAY, "gryte")];
    expect(problems([{ do: "replace", dishId: SOUP, recipeId: "taco" }], two)).toEqual([]);
  });

  it("rører ikke det som er låst, til brukeren vil låse det opp", () => {
    const move: CalendarChange = { do: "move", dishId: PIZZA, date: "2027-01-09" };
    expect(problems([move])).toEqual(["locked"]);
    expect(problems([{ do: "lock", dishId: PIZZA, locked: false }, move])).toEqual([]);
    expect(problems([{ do: "lock", dishId: SOUP, locked: true }])).toEqual([]);
  });

  it("rører ikke det som er laget, og lar restene holde seg til dagene de tåler", () => {
    const cooked = [{ ...PLANNED[0]!, cooked: COOKED }, ...PLANNED.slice(1)];
    expect(problems([{ do: "remove", dishId: FISH }], cooked)).toEqual(["cooked"]);
    expect(problems([{ do: "lock", dishId: FISH, locked: true }], cooked)).toEqual(["cooked"]);
    // Laget 4. januar: til og med 8. januar.
    const moveTo = (date: string): CalendarChange => ({ do: "move", dishId: LEFTOVERS, date });
    expect(problems([moveTo("2027-01-08")])).toEqual([]);
    expect(problems([moveTo("2027-01-09")])).toEqual(["leftovers_too_far"]);
    expect(problems([{ do: "replace", dishId: LEFTOVERS, recipeId: "taco" }])).toEqual([
      "leftovers",
    ]);
  });

  it("legger ingenting på dager som har vært, over ett år frem, eller der retten ligger alt", () => {
    expect(problems([{ do: "add", date: "2027-01-03", recipeId: "gryte" }])).toEqual([
      "day_not_open",
    ]);
    expect(problems([{ do: "add", date: "2028-01-05", recipeId: "gryte" }])).toEqual([
      "day_not_open",
    ]);
    expect(problems([{ do: "add", date: TUESDAY, recipeId: "suppe" }])).toContain("already_there");
  });

  it("kjenner ikke igjen en rett som er tatt bort, heller ikke i samme bestilling", () => {
    const lock: CalendarChange = { do: "lock", dishId: LEFTOVERS, locked: true };
    expect(problems([{ do: "remove", dishId: idOf(7) }])).toEqual(["unknown_dish"]);
    // Restene forsvinner med retten.
    expect(problems([{ do: "remove", dishId: FISH }, lock])).toEqual(["unknown_dish"]);
  });

  it("godtar bare feltene hver endring har", () => {
    expect(CalendarChange.safeParse({ do: "remove", dishId: FISH, date: TODAY }).success).toBe(
      false,
    );
    expect(CalendarChange.safeParse({ do: "add", date: TODAY }).success).toBe(false);
  });
});

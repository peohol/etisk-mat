import { describe, expect, it } from "vitest";
import { addDays } from "./mealCalendar";
import {
  historyStart,
  recentHistory,
  summarizeHistory,
  type CookedMeal,
  type UsedLeftovers,
} from "./mealHistory";

const TODAY = "2027-03-01";
const cooked = (on: string, values: Partial<CookedMeal> = {}): CookedMeal => ({
  on,
  meal: "middag",
  recipeId: "rec-suppe",
  made: 4,
  eaten: 4,
  minutes: null,
  priceNokPerServing: null,
  climateKgPerServing: null,
  ...values,
});
const leftovers = (on: string, values: Partial<UsedLeftovers> = {}): UsedLeftovers => ({
  on,
  meal: "middag",
  kind: "eaten",
  servings: 1,
  ...values,
});
const summary = (meals: CookedMeal[], used: UsedLeftovers[] = []) =>
  summarizeHistory({ cooked: meals, leftovers: used }, "2027-02-01", "2027-02-28");

describe("oppsummeringen av det som er laget og spist", () => {
  it("regner prisen én gang når seks porsjoner spises over to dager", () => {
    // Prøven fra planen: laget søndag, tre spist søndag og tre onsdag. 6 porsjoner à 30 kr = 180 kr.
    const result = summary(
      [cooked("2027-02-07", { made: 6, eaten: 3, priceNokPerServing: 30 })],
      [leftovers("2027-02-10", { servings: 3 })],
    );
    expect(result).toMatchObject({ meals: 2, cooked: 1, dishes: 1, discarded: 0 });
    expect(result.priceNok).toEqual({ value: 30, known: 1 });
  });

  it("veier pris og klima med porsjonene som ble laget, og tiden med antall matlaginger", () => {
    const result = summary([
      cooked("2027-02-01", {
        made: 2,
        priceNokPerServing: 60,
        climateKgPerServing: 2,
        minutes: 30,
      }),
      cooked("2027-02-02", {
        made: 6,
        priceNokPerServing: 20,
        climateKgPerServing: 0.4,
        minutes: 60,
        recipeId: "rec-gryte",
      }),
    ]);
    // (2 × 60 + 6 × 20) / 8 = 30. (2 × 2 + 6 × 0,4) / 8 = 0,8. (30 + 60) / 2 = 45.
    expect(result.priceNok).toEqual({ value: 30, known: 2 });
    expect(result.climateKg.value).toBeCloseTo(0.8, 10);
    expect(result.minutes).toEqual({ value: 45, known: 2 });
    expect(result.dishes).toBe(2);
  });

  it("sier hvor mange matlaginger tallet bygger på, og gir ikke noe tall for under halvparten", () => {
    const priced = cooked("2027-02-01", { priceNokPerServing: 25 });
    expect(summary([priced, cooked("2027-02-02")]).priceNok).toEqual({ value: 25, known: 1 });
    expect(summary([priced, cooked("2027-02-02"), cooked("2027-02-03")]).priceNok).toEqual({
      value: null,
      known: 1,
    });
    expect(summary([]).priceNok).toEqual({ value: null, known: 0 });
  });

  it("gir ingen pris når antall porsjoner er ukjent", () => {
    expect(
      summary([cooked("2027-02-01", { made: null, priceNokPerServing: 25 })]).priceNok,
    ).toEqual({ value: null, known: 0 });
  });

  it("teller to retter til samme middag som ett måltid, og mat laget på forhånd først når den spises", () => {
    const result = summary(
      [
        cooked("2027-02-01"),
        cooked("2027-02-01", { recipeId: "rec-salat" }),
        cooked("2027-02-01", { meal: "frokost" }),
        cooked("2027-02-02", { eaten: 0 }),
        cooked("2027-02-04", { eaten: null }),
      ],
      [leftovers("2027-02-01"), leftovers("2027-02-03")],
    );
    // Middag og frokost 1., rester 3. og en middag 4.
    expect(result).toMatchObject({ meals: 4, cooked: 5 });
  });

  it("teller kastede porsjoner for seg, ikke som måltider", () => {
    expect(
      summary([], [leftovers("2027-02-05", { kind: "discarded", servings: 2 })]),
    ).toMatchObject({ meals: 0, discarded: 2 });
  });
});

describe("de siste 30 dagene", () => {
  const days = (last: string, count: number) =>
    Array.from({ length: count }, (_, day) => cooked(addDays(last, -day)));
  const recent = (meals: CookedMeal[]) => recentHistory({ cooked: meals, leftovers: [] }, TODAY);

  it("vises ikke før ti måltider er registrert", () => {
    expect(recent(days(TODAY, 9))).toBeNull();
    expect(recent(days(TODAY, 10))).toMatchObject({ current: { meals: 10 }, previous: null });
  });

  it("sammenlignes med de 30 dagene før når også de har ti måltider", () => {
    // 30 dager til og med 1. mars begynner 31. januar. De 30 før begynner 1. januar.
    expect(historyStart(TODAY)).toBe("2027-01-01");
    const all = days(TODAY, 80);
    expect(recent(all)).toMatchObject({ current: { meals: 30 }, previous: { meals: 30 } });
    const until = (last: string) => [...days(TODAY, 10), ...days(last, 9)];
    expect(recent(until("2027-01-30"))!.previous).toBeNull();
    expect(recent([...until("2027-01-30"), cooked("2027-01-01")])!.previous).toMatchObject({
      meals: 10,
    });
  });
});

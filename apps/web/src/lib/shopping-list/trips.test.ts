import { describe, expect, it } from "vitest";
import type { PlannedDish, ShoppingPurchase } from "@etisk-mat/domain";
import { shoppingAmount } from "./aggregate";
import { applyChange, shoppingChanges, type CalendarChange } from "./changes";
import { calendarTrips, itemsOf, type ShoppingRecipe } from "./trips";

// 2026-12-31 er en torsdag. Lørdag er ukedag 6.
const TODAY = "2026-12-31";
const FRIDAY = "2027-01-01";
const SUNDAY = "2027-01-03";
const SATURDAY = 6;

type Line = [id: string, grams: number | undefined, kr?: number];
const recipe = (id: string, servings: number, lines: Line[]) =>
  ({
    id,
    slug: id,
    title: id,
    servings,
    ingredients: lines.map(([ingredientId]) => ({
      ingredientId,
      purchaseName: ingredientId,
      category: "grønnsak",
    })),
    ingredientContributions: lines.map(([ingredientId, grams, priceCentralNok]) => ({
      ingredientId,
      name: ingredientId,
      grams,
      priceCentralNok,
    })),
  }) as unknown as ShoppingRecipe;

// Suppa er til 4 og gryta til 2. Begge trenger løk.
const RECIPES = new Map(
  [
    recipe("suppe", 4, [
      ["løk", 200, 5],
      ["linser", 300, 12],
      ["salt", undefined],
      ["ing-mvt-vann", 1000],
    ]),
    recipe("gryte", 2, [
      ["løk", 100, 2.5],
      ["løk", 50, 1.25],
      ["ris", 150, 6],
    ]),
  ].map((view) => [view.id, view]),
);

const dish = (id: string, date: string, change: Partial<PlannedDish> = {}): PlannedDish => ({
  id,
  date,
  meal: "middag",
  recipeId: id,
  locked: false,
  cooked: null,
  portions: { servings: null, eating: null, leftovers: [] },
  leftoversOf: null,
  ...change,
});

function build(
  dishes: PlannedDish[],
  {
    weekdays = [],
    purchases = [],
    pantry = [],
  }: Partial<{
    weekdays: number[];
    purchases: ShoppingPurchase[];
    pantry: string[];
  }> = {},
) {
  return calendarTrips({
    today: TODAY,
    weekdays,
    dishes,
    recipeById: RECIPES,
    purchases,
    pantry: new Set(pantry),
  });
}
/** «løk 350 g», med ✓ foran det som er krysset av. */
const rows = (trip: ReturnType<typeof build>[number] | undefined) =>
  itemsOf(trip!.list).map(
    (item) => `${item.checked ? "✓ " : ""}${item.name} ${shoppingAmount(item) ?? "-"}`,
  );
const buy = (trip: ReturnType<typeof build>[number] | undefined, ingredientId: string) =>
  trip!.needs[ingredientId]!;

describe("handlelista fra kalenderen", () => {
  it("summerer varene to retter deler, og trekker bare fra bidraget til den som fjernes", () => {
    const [both] = build([dish("suppe", TODAY), dish("gryte", FRIDAY)]);
    expect(rows(both)).toEqual(["Linser 300 g", "Løk 350 g", "Ris 150 g", "Salt -"]);
    // 5 + 2,50 + 1,25 + 12 + 6 kr.
    expect(both!.list.totalCentralNok).toBeCloseTo(26.75);

    const [left] = build([dish("gryte", FRIDAY)]);
    expect(rows(left)).toEqual(["Løk 150 g", "Ris 150 g"]);
  });

  it("følger porsjonene som lages, og handler ikke til rester eller det som er laget", () => {
    const portions = { servings: 6, eating: 3, leftovers: [{ date: SUNDAY, servings: 3 }] };
    const leftoversOf = { dishId: "suppe", date: TODAY, cooked: null, eaten: null };
    const cooked = { id: "c", on: TODAY, used: 0, feedback: null };
    const [trip, ...more] = build([
      dish("suppe", TODAY, { portions }),
      dish("rester", SUNDAY, { recipeId: "suppe", leftoversOf }),
      dish("gryte", TODAY, { cooked }),
    ]);
    // 6 av 4 porsjoner er 1,5 ganger oppskriften.
    expect(rows(trip)).toEqual(["Linser 450 g", "Løk 300 g", "Salt -"]);
    expect(trip!.list.totalCentralNok).toBeCloseTo(25.5);
    expect(more).toEqual([]);
  });

  it("deler varene på handledagene", () => {
    const trips = build([dish("suppe", FRIDAY), dish("gryte", SUNDAY)], { weekdays: [SATURDAY] });
    expect(trips.map(({ from, to, shoppingDay }) => [from, to, shoppingDay])).toEqual([
      ["2026-12-31", "2027-01-01", false],
      ["2027-01-02", "2027-01-08", true],
    ]);
    expect(trips.map((trip) => rows(trip).length)).toEqual([3, 2]);
  });

  it("beholder kryssene når retter flyttes, fjernes og legges til", () => {
    const [first] = build([dish("suppe", TODAY), dish("gryte", FRIDAY)]);
    const purchases = [...buy(first, "løk"), ...buy(first, "ris"), ...buy(first, "salt")];
    expect(rows(build([dish("suppe", TODAY), dish("gryte", FRIDAY)], { purchases })[0])).toEqual([
      "Linser 300 g",
      "✓ Løk 350 g",
      "✓ Ris 150 g",
      "✓ Salt -",
    ]);
    // Suppa er fjernet og gryta er flyttet til neste handletur.
    const [moved] = build([dish("gryte", SUNDAY)], { purchases, weekdays: [SATURDAY] });
    expect(rows(moved)).toEqual(["✓ Løk 150 g", "✓ Ris 150 g"]);
    // En ny rett trenger mer løk enn det som er krysset av.
    const more = dish("ny", SUNDAY, { recipeId: "gryte" });
    const [added] = build([dish("suppe", TODAY), more], { purchases });
    const onion = itemsOf(added!.list).find(({ name }) => name === "Løk");
    expect(onion).toMatchObject({ grams: 350, checked: false, boughtGrams: 200 });
    expect(added!.alreadyBought).toEqual({
      løk: [{ dishId: "suppe", ingredientId: "løk", grams: 200 }],
    });
  });

  it("setter det brukeren har hjemme for seg, uten pris i summen", () => {
    const [trip] = build([dish("suppe", TODAY)], { pantry: ["linser"] });
    expect(rows(trip)).toEqual(["Løk 200 g", "Salt -"]);
    expect(itemsOf(trip!.atHome).map(({ name }) => name)).toEqual(["Linser"]);
    expect(trip!.list.totalCentralNok).toBeCloseTo(5);
  });

  it("sier fra om en rett uten oppskrift i stedet for å tie", () => {
    const [trip] = build([dish("borte", TODAY)]);
    expect(trip!.dishes).toEqual([{ id: "borte", date: TODAY, recipe: null }]);
    expect(trip!.list.itemCount).toBe(0);
  });
});

describe("forskjellen på handlelista før en endring lagres", () => {
  const dishes = [dish("suppe", TODAY), dish("gryte", FRIDAY)];
  const diff = (change: CalendarChange, options: Parameters<typeof build>[1] = {}) =>
    shoppingChanges(
      build(dishes, options),
      build(applyChange(dishes, change), options),
      Boolean(options?.weekdays?.length),
    );
  const names = (items: { name: string }[]) => items.map(({ name }) => name);

  it("viser hva som utgår og hva det blir mindre av når en rett fjernes", () => {
    const purchases = buy(build(dishes)[0], "ris");
    const [trip, ...more] = diff({ kind: "remove", id: "gryte" }, { purchases });
    expect(more).toEqual([]);
    expect(trip).toEqual({
      from: TODAY,
      title: "De neste sju dagene",
      added: [],
      removed: [{ name: "Ris", amount: "150 g", bought: true }],
      // 200 + 100 + 50 g.
      changed: [{ name: "Løk", before: "350 g", after: "200 g" }],
    });
  });

  it("viser begge handleturene når en rett flyttes mellom dem, og ingenting ellers", () => {
    const move = (to: string): CalendarChange => ({
      kind: "move",
      moves: [{ id: "gryte", recipeId: "gryte", from: FRIDAY, to }],
    });
    expect(diff(move(SUNDAY))).toEqual([]);
    const trips = diff(move(SUNDAY), { weekdays: [SATURDAY] });
    expect(trips.map(({ title }) => title)).toEqual(["Før lørdag 2. januar", "Lørdag 2. januar"]);
    expect(names(trips[0]!.removed)).toEqual(["Ris"]);
    expect(names(trips[1]!.added)).toEqual(["Løk", "Ris"]);
  });

  it("regner med den nye oppskriften og de nye porsjonene", () => {
    const [replaced] = diff({ kind: "replace", id: "gryte", toRecipeId: "suppe" });
    expect(names(replaced!.removed)).toEqual(["Ris"]);
    expect(replaced!.changed).toEqual([
      { name: "Linser", before: "300 g", after: "600 g" },
      { name: "Løk", before: "350 g", after: "400 g" },
    ]);
    const [portions] = diff({ kind: "portions", id: "gryte", servings: 4 });
    expect(portions!.changed).toEqual([
      { name: "Løk", before: "350 g", after: "500 g" },
      { name: "Ris", before: "150 g", after: "300 g" },
    ]);
    expect(diff({ kind: "portions", id: "gryte", servings: 2 })).toEqual([]);
  });
});

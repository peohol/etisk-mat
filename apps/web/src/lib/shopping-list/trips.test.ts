import { describe, expect, it } from "vitest";
import { lineQuantityRule, type PlannedDish, type ShoppingPurchase } from "@etisk-mat/domain";
import { boughtAmount, shoppingAmount } from "./aggregate";
import { applyChange, shoppingChanges, type CalendarChange } from "./changes";
import { calendarTrips, itemsOf, type ShoppingRecipe } from "./trips";

// 2026-12-31 er en torsdag. Lørdag er ukedag 6.
const TODAY = "2026-12-31";
const FRIDAY = "2027-01-01";
const SUNDAY = "2027-01-03";
const SATURDAY = 6;

type Line = [id: string, grams: number | undefined, kr?: number];
/** Bare bønnene og løken har kjente kjøpsenheter: bokser à 400 g, og løse løk på 100 g. */
const SOLD_AS: Record<string, object> = {
  bønner: { packs: [{ unit: "boks", netGrams: 400, basis: "judged" }] },
  rødløk: { loose: true },
};
const recipe = (id: string, servings: number, lines: Line[]) =>
  ({
    id,
    slug: id,
    title: id,
    servings,
    personalPortion: { covers: "retten", mealKcal: 400, maxFactor: 2 },
    ingredients: lines.map(([ingredientId, grams]) => ({
      ingredientId,
      purchaseName: ingredientId,
      category: "grønnsak",
      ...(grams === undefined ? {} : { displayUnit: "g", displayQuantity: grams }),
      ...(ingredientId === "rødløk" ? { gramPerPiece: 100 } : {}),
      quantityRule: lineQuantityRule(
        { ingredientId, category: "grønnsak" },
        { name: ingredientId, basis: "judged", ...SOLD_AS[ingredientId] },
        undefined,
      ),
    })),
    ingredientContributions: lines.map(([ingredientId, grams, priceCentralNok]) => ({
      ingredientId,
      name: ingredientId,
      grams,
      nutrients: {},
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
    recipe("gryterett", 4, [
      ["bønner", 500, 25],
      ["rødløk", 150, 6],
    ]),
    recipe("bønnesalat", 2, [
      ["bønner", 250, 12.5],
      ["rødløk", 50, 2],
    ]),
    recipe("bønner-etter-smak", 2, [["bønner", undefined]]),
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
  sides: null,
  leftoversOf: null,
  ...change,
});

function build(
  dishes: PlannedDish[],
  {
    weekdays = [],
    purchases = [],
    pantry = [],
    targetKcal = null,
    sidesOf,
    keepsDaysOf = () => undefined,
    checkDateOf = () => false,
  }: Partial<{
    weekdays: number[];
    purchases: ShoppingPurchase[];
    pantry: string[];
    targetKcal: number | null;
    sidesOf: Parameters<typeof calendarTrips>[0]["sidesOf"];
    keepsDaysOf: (id: string) => number | undefined;
    checkDateOf: (id: string) => boolean;
  }> = {},
) {
  return calendarTrips({
    today: TODAY,
    weekdays,
    dishes,
    recipeById: RECIPES,
    ...(sidesOf ? { sidesOf } : {}),
    purchases,
    pantry: new Set(pantry),
    keepsDaysOf,
    checkDateOf,
    quantityMode: "exact",
    targetKcal,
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

  it("handler til porsjonene brukeren vil ha, når hen har et fast kcal-mål", () => {
    const portions = { servings: 2, eating: null, leftovers: [] };
    // Halve oppskriften, og 600 av 400 kcal i hver porsjon: 0,5 × 1,5.
    const [trip] = build([dish("suppe", TODAY, { portions })], { targetKcal: 600 });
    expect(rows(trip)).toEqual(["Linser 225 g", "Løk 150 g", "Salt -"]);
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

  it("runder summen av rettene opp til hele pakninger og stykker, med prisen for det man kjøper", () => {
    const salad = dish("bønnesalat", FRIDAY);
    const [one] = build([salad]);
    expect(rows(one)).toEqual([
      "Bønner 1 boks à 400 g (du trenger 250 g)",
      "Rødløk 1 stk (ca. 100 g)",
    ]);
    // 400 g bønner à 50 kr/kg og én løk til 4 kr.
    expect(one!.list.totalCentralNok).toBeCloseTo(24);

    const [both] = build([dish("gryterett", TODAY), salad]);
    // 500 + 250 g er to bokser, ikke tre. Halvannen og en halv løk er to.
    expect(rows(both)).toEqual(["Bønner 2 bokser à 400 g", "Rødløk 2 stk (ca. 200 g)"]);
    expect(both!.list.totalCentralNok).toBeCloseTo(48);

    const [partly] = build([dish("gryterett", TODAY), salad], { purchases: buy(one, "bønner") });
    expect(partly!.list.groups[0]!.items[0]).toMatchObject({ checked: false, boughtGrams: 250 });
    expect(boughtAmount(partly!.list.groups[0]!.items[0]!)).toBe("1 boks à 400 g");
  });

  it("regner varen som handlet når det som er kjøpt til én rett, dekker den neste også", () => {
    const portions = { servings: 1, eating: null, leftovers: [] };
    const first = dish("bønnesalat", TODAY, { portions });
    const second = dish("salat-igjen", FRIDAY, { recipeId: "bønnesalat", portions });
    const [one] = build([first]);
    // 125 g til den første retten ga en boks på 400 g. Den neste trenger også 125 g.
    const [both] = build([first, second], { purchases: buy(one, "bønner") });
    const beans = itemsOf(both!.list).find(({ name }) => name === "Bønner")!;
    expect(beans).toMatchObject({ grams: 250, checked: true });
    expect(boughtAmount(beans)).toBeNull();
    // Tas krysset bort, er alt borte, og ikke bare det siste.
    expect(both!.alreadyBought).toEqual({});
    expect(both!.list.checkedCount).toBe(1);
  });

  describe("med tilbehør", () => {
    // Suppa til 4: 55 g ris og 25 g løk til hver. Uten valg er begge med.
    const grams: Record<string, number> = { ris: 220, løk: 100 };
    const sidesOf = ({ recipeId, sides }: PlannedDish) => {
      const chosen = recipeId === "suppe" ? (sides ?? ["ris", "løk"]) : [];
      if (chosen.length === 0) return undefined;
      const view = recipe(
        "tilbehør",
        4,
        chosen.map((id) => [id, grams[id]!, grams[id]! / 50]),
      );
      return { additions: chosen.map((label) => ({ label })), view };
    };
    const soup = dish("suppe", TODAY);

    it("handler til retten og tilbehøret, og sier hva retten er med", () => {
      const [trip] = build([soup, dish("gryte", FRIDAY)], { sidesOf });
      // Løk: 200 + 100 + 150 g. Ris: 220 + 150 g.
      expect(rows(trip)).toEqual(["Linser 300 g", "Løk 450 g", "Ris 370 g", "Salt -"]);
      expect(trip!.dishes.map(({ sides }) => sides)).toEqual([["ris", "løk"], []]);
      // Retten og tilbehøret er samme behov: 300 g løk til suppa.
      expect(buy(trip, "løk")).toMatchObject([
        { dishId: "suppe", grams: 300 },
        { dishId: "gryte", grams: 150 },
      ]);
    });

    it("følger porsjonene og kcal-målet til retten", () => {
      const portions = { servings: 2, eating: null, leftovers: [] };
      const [trip] = build([dish("suppe", TODAY, { portions })], { sidesOf, targetKcal: 600 });
      // Halve oppskriften, og 600 av 400 kcal: 0,75 ganger 300 g løk og 220 g ris, med to gjeldende siffer.
      expect(buy(trip, "løk")[0]!.grams).toBeCloseTo(225);
      expect(buy(trip, "ris")[0]!.grams).toBeCloseTo(165);
    });

    it("viser forskjellen før tilbehøret endres, og tar det bort når retten byttes ut", () => {
      const chosen = [{ ...soup, sides: ["ris"] }];
      const diff = (change: CalendarChange) =>
        shoppingChanges(
          build(chosen, { sidesOf }),
          build(applyChange(chosen, change), { sidesOf }),
          false,
        )[0]!.toBuy;
      expect(diff({ kind: "sides", id: "suppe", sides: [] }).removed).toEqual(["Ris 220 g"]);
      expect(diff({ kind: "sides", id: "suppe", sides: null }).changed).toEqual([
        "Løk fra 200 g til 300 g",
      ]);
      expect(
        applyChange(chosen, { kind: "replace", id: "suppe", toRecipeId: "gryte" }),
      ).toMatchObject([{ recipeId: "gryte", sides: null }]);
    });
  });

  it("setter det brukeren har hjemme for seg, uten pris i summen", () => {
    const [trip] = build([dish("suppe", TODAY)], { pantry: ["linser"] });
    expect(rows(trip)).toEqual(["Løk 200 g", "Salt -"]);
    expect(itemsOf(trip!.atHome).map(({ name }) => name)).toEqual(["Linser"]);
    expect(trip!.list.totalCentralNok).toBeCloseTo(5);
  });

  describe("med åpnede pakker", () => {
    // Bønnene holder fire dager etter åpning. En halv oppskrift trenger 125 g av en boks på 400 g.
    const keepsDaysOf = (id: string) => (id === "bønner" ? 4 : undefined);
    const half = { servings: 1, eating: null, leftovers: [] };
    const salad = (id: string, date: string, change: Partial<PlannedDish> = {}) =>
      dish(id, date, { recipeId: "bønnesalat", portions: half, ...change });
    const beansIn = (list: Parameters<typeof itemsOf>[0]) =>
      itemsOf(list).find(({ ingredientId }) => ingredientId === "bønner");

    it("bruker resten fra forrige handletur i stedet for å kjøpe en ny, og ber brukeren sjekke den", () => {
      const dishes = [salad("a", FRIDAY), salad("b", SUNDAY)];
      const [first, second] = build(dishes, { weekdays: [SATURDAY], keepsDaysOf });
      expect(shoppingAmount(beansIn(first!.list)!)).toBe("1 boks à 400 g (du trenger 125 g)");
      expect(first!.surplus).toEqual([]);

      expect(beansIn(second!.list)).toBeUndefined();
      const rest = beansIn(second!.atHome)!;
      expect(shoppingAmount(rest)).toBe("125 g");
      expect(rest.openPack?.restFrom).toBe(FRIDAY);
      // 400 - 125 - 125 g, åpnet fredag 1. januar.
      expect(second!.surplus).toEqual([
        {
          ingredientId: "bønner",
          name: "Bønner",
          amount: { quantity: 150, unit: "g" },
          until: "2027-01-05",
        },
      ]);
    });

    it("kjøper en boks til når den første ikke holder til neste rett", () => {
      const dishes = [salad("a", TODAY), salad("b", "2027-01-05")];
      const [trip] = build(dishes, { keepsDaysOf });
      const beans = beansIn(trip!.list)!;
      expect(shoppingAmount(beans)).toBe("2 bokser à 400 g (du trenger 250 g)");
      expect(beans.openPack).toMatchObject({ extra: 1, restFrom: null });
      // To bokser à 20 kr, og ikke handlet selv om den første er krysset av.
      expect(beans.priceCentralNok).toBeCloseTo(40);
      // 275 g igjen i hver av dem: den første går ut mandag, den andre lørdag.
      expect(trip!.surplus.map(({ amount, until }) => [amount.quantity, until])).toEqual([
        [275, "2027-01-04"],
        [275, "2027-01-09"],
      ]);
      const [one] = build([salad("a", TODAY)], { keepsDaysOf });
      const [partly] = build(dishes, { keepsDaysOf, purchases: buy(one, "bønner") });
      expect(beansIn(partly!.list)!.checked).toBe(false);

      const [known] = build(dishes);
      expect(shoppingAmount(beansIn(known!.list)!)).toBe("1 boks à 400 g (du trenger 250 g)");
      expect(known!.surplus).toEqual([]);
    });

    it("regner med det som ble åpnet til en rett som er laget, men ikke til en som ble hoppet over", () => {
      const WEDNESDAY = "2026-12-30";
      const cooked = { id: "laget", on: WEDNESDAY, used: 0, feedback: null };
      const restFrom = (before: Partial<PlannedDish>) => {
        const [trip] = build([salad("a", WEDNESDAY, before), salad("b", FRIDAY)], { keepsDaysOf });
        return beansIn(trip!.atHome)?.openPack?.restFrom;
      };
      expect(restFrom({ cooked })).toBe(WEDNESDAY);
      expect(restFrom({})).toBeUndefined();
    });

    it("lar det som er krysset av, bli stående der brukeren krysset det av", () => {
      const cooked = { id: "laget", on: TODAY, used: 0, feedback: null };
      const [before] = build([salad("a", TODAY), salad("b", FRIDAY)], { keepsDaysOf });
      const rest = [salad("a", TODAY, { cooked }), salad("b", FRIDAY)];

      // Kjøpt til begge rettene. Den første er laget, og resten dekker den andre.
      const [bought] = build(rest, { keepsDaysOf, purchases: buy(before, "bønner") });
      expect(beansIn(bought!.list)).toMatchObject({ checked: true });
      expect(beansIn(bought!.atHome)).toBeUndefined();

      // Sjekket hjemme. Da er det ikke kjøpt noe, og prisen skal ikke med.
      const [toCheck] = build(rest, { keepsDaysOf });
      expect(beansIn(toCheck!.atHome)!.openPack).not.toHaveProperty("checkDate");
      const [unsure] = build(rest, { keepsDaysOf, checkDateOf: () => true });
      expect(beansIn(unsure!.atHome)!.openPack?.checkDate).toBe(true);
      const checks = buy(toCheck, "bønner");
      expect(checks).toMatchObject([{ dishId: "b", atHome: true }]);
      const [found] = build(rest, { keepsDaysOf, purchases: checks });
      expect(beansIn(found!.atHome)).toMatchObject({ checked: true });
      expect(beansIn(found!.list)).toBeUndefined();
      expect(found!.list.totalCentralNok).toBeCloseTo(toCheck!.list.totalCentralNok);

      // En rett til trenger mer enn resten. Da er det et kjøp, også for retten som var sjekket.
      const more = { portions: { servings: 8, eating: 8, leftovers: [] } };
      const [both] = build([...rest, salad("c", SUNDAY, more)], { keepsDaysOf, purchases: checks });
      expect(buy(both, "bønner")).toMatchObject([
        { dishId: "b", atHome: false },
        { dishId: "c", atHome: false },
      ]);
    });

    it("teller hver boks når tre retter må ha sin egen", () => {
      const short = build(
        [TODAY, SUNDAY, "2027-01-06"].map((date, index) => salad(`s${index}`, date)),
        { keepsDaysOf: (id) => (id === "bønner" ? 2 : undefined) },
      )[0]!;
      expect(shoppingAmount(beansIn(short.list)!)).toBe("3 bokser à 400 g (du trenger 375 g)");
      expect(beansIn(short.list)!.openPack?.extra).toBe(2);
    });

    it("runder av som lista når det mangler litt, og kjøper en til bare når resten går ut", () => {
      // 100 + 320 g av bokser à 400 g: 20 g mangler, som er under 5 %.
      const grams = (amount: number) => ({
        portions: { servings: amount / 125, eating: null, leftovers: [] },
      });
      const week = [salad("a", TODAY, grams(100)), salad("b", SUNDAY, grams(320))];
      const withDays = (days: number) => build(week, { keepsDaysOf: () => days })[0]!;

      expect(beansIn(withDays(9).list)).toMatchObject({ purchase: { units: [{ count: 1 }] } });
      expect(beansIn(withDays(9).list)!.openPack).toBeUndefined();
      const beansLeft = ({ surplus }: ReturnType<typeof withDays>) =>
        surplus
          .filter(({ ingredientId }) => ingredientId === "bønner")
          .map(({ amount }) => Math.round(amount.quantity));
      expect(beansLeft(withDays(9))).toEqual([]);

      expect(beansIn(withDays(2).list)).toMatchObject({
        purchase: { units: [{ count: 2 }] },
        openPack: { extra: 1, restFrom: null },
      });
      expect(beansLeft(withDays(2))).toEqual([300, 80]);
    });

    it("sier ingenting om resten når en av rettene ikke oppgir mengden", () => {
      const cooked = { id: "laget", on: TODAY, used: 0, feedback: null };
      const [trip] = build(
        [salad("a", TODAY, { cooked }), salad("b", FRIDAY), dish("bønner-etter-smak", SUNDAY)],
        { keepsDaysOf },
      );
      expect(beansIn(trip!.atHome)).toBeUndefined();
      expect(beansIn(trip!.list)).toBeDefined();
      expect(trip!.surplus).toEqual([]);
    });
  });

  it("sier fra om en rett uten oppskrift i stedet for å tie", () => {
    const [trip] = build([dish("borte", TODAY)]);
    expect(trip!.dishes).toEqual([{ id: "borte", date: TODAY, recipe: null, sides: [] }]);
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
  const none = { added: [], removed: [], changed: [] };

  it("viser hva som utgår og hva det blir mindre av når en rett fjernes", () => {
    const purchases = buy(build(dishes)[0], "ris");
    expect(diff({ kind: "remove", id: "gryte" }, { purchases })).toEqual([
      {
        from: TODAY,
        title: "De neste sju dagene",
        // Løk: 200 + 100 + 50 g.
        toBuy: {
          added: [],
          removed: ["Ris 150 g (handlet)"],
          changed: ["Løk fra 350 g til 200 g"],
        },
        atHome: none,
      },
    ]);
  });

  it("viser begge handleturene når en rett flyttes mellom dem, og ingenting ellers", () => {
    const move = (to: string): CalendarChange => ({
      kind: "move",
      moves: [{ id: "gryte", recipeId: "gryte", from: FRIDAY, to }],
    });
    expect(diff(move(SUNDAY))).toEqual([]);
    const trips = diff(move(SUNDAY), { weekdays: [SATURDAY] });
    expect(trips.map(({ title }) => title)).toEqual(["Før lørdag 2. januar", "Lørdag 2. januar"]);
    expect(trips[0]!.toBuy.removed).toEqual(["Ris 150 g"]);
    expect(trips[1]!.toBuy.added).toEqual(["Løk 150 g", "Ris 150 g"]);
  });

  it("regner med den nye oppskriften og de nye porsjonene", () => {
    const [replaced] = diff({ kind: "replace", id: "gryte", toRecipeId: "suppe" });
    expect(replaced!.toBuy.removed).toEqual(["Ris 150 g"]);
    expect(replaced!.toBuy.changed).toEqual([
      "Linser fra 300 g til 600 g",
      "Løk fra 350 g til 400 g",
    ]);
    const purchases = buy(build(dishes)[0], "ris");
    const [portions] = diff({ kind: "portions", id: "gryte", servings: 4 }, { purchases });
    expect(portions!.toBuy.changed).toEqual([
      "Løk fra 350 g til 500 g",
      "Ris fra 150 g til 300 g (150 g handlet)",
    ]);
    expect(diff({ kind: "portions", id: "gryte", servings: 2 })).toEqual([]);
  });

  it("viser at kryssene flytter seg, også når mengdene er de samme", () => {
    const swapped = [
      dish("a", FRIDAY, { recipeId: "gryte" }),
      dish("b", SUNDAY, { recipeId: "gryte" }),
    ];
    const options = { weekdays: [SATURDAY] };
    const purchases = buy(build(swapped, options)[0], "ris");
    const after = applyChange(swapped, {
      kind: "move",
      moves: [
        { id: "a", recipeId: "gryte", from: FRIDAY, to: SUNDAY },
        { id: "b", recipeId: "gryte", from: SUNDAY, to: FRIDAY },
      ],
    });
    const trips = shoppingChanges(
      build(swapped, { ...options, purchases }),
      build(after, { ...options, purchases }),
      true,
    );
    expect(trips.map(({ toBuy }) => toBuy.changed)).toEqual([
      ["Ris 150 g: handlet før, ikke handlet nå"],
      ["Ris 150 g: ikke handlet før, handlet nå"],
    ]);
  });

  it("viser varene brukeren har hjemme for seg", () => {
    const [trip] = diff({ kind: "portions", id: "gryte", servings: 4 }, { pantry: ["løk", "ris"] });
    expect(trip!.toBuy).toEqual(none);
    expect(trip!.atHome.changed).toEqual(["Løk fra 350 g til 500 g", "Ris fra 150 g til 300 g"]);
  });
});

import type { MealAddition } from "@etisk-mat/domain";
import { describe, expect, it, vi } from "vitest";
import type { RecipeListItem } from "@/lib/recipe-list";
import type { RecipeView } from "@/lib/recipe-data";
import { formatDay, relativeDay, todayInNorway } from "./dates";
import { frontPageDishes, toCalendarDishes, type CalendarDish } from "./server";
import { FIGURE_COLUMNS, recipeSnapshot, snapshotFigures } from "./snapshot";

vi.mock("server-only", () => ({}));

describe("datoene i kalenderen", () => {
  it("følger norsk tid, ikke serverens", () => {
    // 23.30 UTC er 00.30 i Norge om vinteren.
    expect(todayInNorway(new Date("2026-12-28T23:30:00Z"))).toBe("2026-12-29");
    expect(todayInNorway(new Date("2026-12-28T22:30:00Z"))).toBe("2026-12-28");
  });

  it("skriver dagen slik man sier den", () => {
    expect(formatDay("2026-12-28")).toBe("mandag 28. desember");
    expect(relativeDay("2026-12-28", "2026-12-28")).toBe("i dag");
    expect(relativeDay("2026-12-29", "2026-12-28")).toBe("i morgen");
    expect(relativeDay("2026-12-27", "2026-12-28")).toBe("i går");
    expect(relativeDay("2027-01-01", "2026-12-28")).toBe("fredag 1. januar");
  });
});

describe("rettene i kalenderen", () => {
  const dish = {
    id: "00000000-0000-4000-8000-000000000001",
    date: "2026-12-28",
    meal: "middag" as const,
    recipeId: "rec-falafel",
    locked: false,
    cooked: null,
    portions: { servings: null, eating: null, leftovers: [] },
    sides: null,
    leftoversOf: null,
  };

  it("sier fra når oppskriften ikke lenger er synlig, i stedet for å skjule retten", () => {
    expect(toCalendarDishes([dish], [])).toEqual([{ ...dish, recipe: null, sideChoices: [] }]);
  });

  it("henter tittel og bilde fra oppskriften", () => {
    const recipe = { id: "rec-falafel", slug: "falafel", title: "Falafel" } as RecipeListItem;
    expect(toCalendarDishes([dish], [recipe])[0]?.recipe).toMatchObject({
      slug: "falafel",
      title: "Falafel",
    });
  });
});

describe("kalenderen på forsiden", () => {
  const TODAY = "2026-12-28";
  const dish = (date: string, change: Partial<CalendarDish> = {}): CalendarDish => ({
    id: date,
    date,
    meal: "middag",
    recipeId: "rec-falafel",
    locked: false,
    cooked: null,
    portions: { servings: null, eating: null, leftovers: [] },
    sides: null,
    leftoversOf: null,
    recipe: { slug: "falafel", title: "Falafel", servings: 4, timeLabel: null },
    sideChoices: [],
    ...change,
  });
  const cooked = { id: "00000000-0000-4000-8000-0000000000c1", on: TODAY, used: 0, feedback: null };

  it("har ingenting å vise uten en rett i dag eller en som gjenstår", () => {
    expect(frontPageDishes([], TODAY)).toBeNull();
    // Morgendagens rett er laget i dag.
    expect(frontPageDishes([dish("2026-12-29", { cooked })], TODAY)).toBeNull();
    // Oppskriften er skjult.
    expect(frontPageDishes([dish("2026-12-29", { recipe: null })], TODAY)).toBeNull();
  });

  it("viser dagens rett også når den er laget, og de tre neste", () => {
    const dates = ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"];
    const shown = frontPageDishes(
      [dish(TODAY, { cooked }), ...dates.map((date) => dish(date))],
      TODAY,
    );
    expect(shown?.todays.map(({ date }) => date)).toEqual([TODAY]);
    expect(shown?.upcoming.map(({ date }) => date)).toEqual(dates.slice(0, 3));
  });
});

describe("oppskriftsversjonen", () => {
  const view = {
    id: "rec-falafel",
    title: "Falafel",
    servings: 6,
    updatedAt: "2026-12-01",
    ingredientContributions: [{ ingredientId: "ing-kikerter", name: "Kikerter", grams: 250 }],
    scores: [],
  } as unknown as RecipeView;
  const print = (change: Partial<RecipeView> = {}) =>
    recipeSnapshot({ ...view, ...change }).fingerprint;

  it("er den samme når innholdet er det samme", () => {
    expect(print()).toMatch(/^[0-9a-f]{64}$/);
    expect(print({ updatedAt: "2026-12-28" })).toBe(print());
  });

  it("er ny når mengden eller antall porsjoner er endret", () => {
    const more = [{ ...view.ingredientContributions[0]!, grams: 300 }];
    expect(print({ ingredientContributions: more })).not.toBe(print());
    expect(print({ servings: 4 })).not.toBe(print());
  });

  it("husker hele måltidet når retten ble laget med tilbehør", () => {
    const additions = [{ side: "ris" as const, grams: 55 }] as MealAddition[];
    const rice = { ingredientId: "ing-kokt-ris", name: "Ris", grams: 330, nutrients: {} };
    const meal = { ...view, ingredientContributions: [...view.ingredientContributions, rice] };
    const snapshot = recipeSnapshot(view, { additions, view: meal as RecipeView });
    expect(snapshot.fingerprint).not.toBe(print());
    expect(snapshot.content).toMatchObject({
      ingredients: [{ ingredientId: "ing-kikerter" }],
      meal: {
        sides: [{ side: "ris", grams: 55 }],
        ingredients: [{ ingredientId: "ing-kikerter" }, { ingredientId: "ing-kokt-ris" }],
      },
    });
  });
});

describe("tallene fra en lagret rett", () => {
  const climate = (amountPerServing: number, partial = false) => [
    { label: "Klimagassutslipp", unit: "kg_co2e" as const, amountPerServing, partial },
  ];
  /** Svaret databasen gir når `FIGURE_COLUMNS` hentes fra innholdet. */
  const figuresOf = (view: Partial<RecipeView>, meal?: Partial<RecipeView>) => {
    const scored = { scores: [], ...view } as unknown as RecipeView;
    const { fingerprint, recipeId, content } = recipeSnapshot(
      { ...scored, id: "rec-falafel", servings: 4 },
      meal && { additions: [], view: { ...scored, ...meal } as RecipeView },
    );
    const stored = JSON.parse(JSON.stringify(content));
    const row = FIGURE_COLUMNS.split(",").map((column) => {
      const [name, path] = column.split(":");
      const value = path
        ?.split("->")
        .slice(1)
        .reduce((part, key) => part?.[key], stored);
      return [name, path ? (value ?? null) : name === "fingerprint" ? fingerprint : recipeId];
    });
    return snapshotFigures(Object.fromEntries(row));
  };

  it("gjelder hele måltidet når retten ble laget med tilbehør", () => {
    const dish = { comparablePriceNok: 20.4, environmentRows: climate(0.5) };
    expect(figuresOf(dish)).toMatchObject({
      recipeId: "rec-falafel",
      servings: 4,
      priceNokPerServing: 20.4,
      climateKgPerServing: 0.5,
    });
    expect(
      figuresOf(dish, { comparablePriceNok: 31, environmentRows: climate(0.7) }),
    ).toMatchObject({ priceNokPerServing: 31, climateKgPerServing: 0.7 });
  });

  it("er ukjente når noe mangler, også når bare tilbehøret mangler tall", () => {
    const partial = {
      priceComplete: false,
      pricePerServingNok: 12,
      environmentRows: climate(0.3, true),
    };
    const unknown = { priceNokPerServing: null, climateKgPerServing: null };
    expect(figuresOf(partial)).toMatchObject(unknown);
    expect(
      figuresOf(
        { comparablePriceNok: 20, environmentRows: climate(0.5) },
        { ...partial, comparablePriceNok: undefined },
      ),
    ).toMatchObject(unknown);
    expect(figuresOf({ environmentRows: null })).toMatchObject(unknown);
  });

  it("bruker den hele prisen når retten ble lagret før sammenligningsprisen fantes", () => {
    expect(figuresOf({ priceComplete: true, pricePerServingNok: 25 }).priceNokPerServing).toBe(25);
  });
});

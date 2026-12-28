import { describe, expect, it, vi } from "vitest";
import type { RecipeListItem } from "@/lib/recipe-list";
import type { RecipeView } from "@/lib/recipe-data";
import { formatDay, relativeDay, todayInNorway } from "./dates";
import { toCalendarDishes } from "./server";
import { recipeSnapshot } from "./snapshot";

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
    cookedOn: null,
  };

  it("sier fra når oppskriften ikke lenger er synlig, i stedet for å skjule retten", () => {
    expect(toCalendarDishes([dish], [])).toEqual([
      { id: dish.id, date: dish.date, cookedOn: null, recipe: null },
    ]);
  });

  it("henter tittel og bilde fra oppskriften", () => {
    const recipe = { id: "rec-falafel", slug: "falafel", title: "Falafel" } as RecipeListItem;
    expect(toCalendarDishes([dish], [recipe])[0]?.recipe).toMatchObject({
      slug: "falafel",
      title: "Falafel",
    });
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
});

import { describe, expect, it } from "vitest";
import {
  NO_RECIPE_CATEGORIES,
  type RecipeCategories,
  type Score,
  type ScoreDimension,
} from "@etisk-mat/domain";
import { DEFAULT_FILTERS, filterRecipes, type Filters, type RecipeListItem } from "./recipe-list";

/* Kategoriene sammen med søk, minsteskår og allergener. Selve ELLER/OG-regelen testes i domenepakken. */

const item = (
  title: string,
  categories: Partial<RecipeCategories>,
  rest: Partial<RecipeListItem> = {},
): RecipeListItem => ({
  id: title,
  slug: title,
  title,
  servings: 4,
  timeLabel: null,
  personalPortion: null,
  categories: { ...NO_RECIPE_CATEGORIES, ...categories },
  scores: [],
  diet: null,
  dietChips: [],
  searchText: title,
  ingredientIds: [],
  allergens: { certain: [], varying: [], unknown: [] },
  ...rest,
});

const scores = (values: Partial<Record<ScoreDimension, number>>) =>
  Object.entries(values).map(([dimension, value]) => ({
    dimension,
    value,
    confidence: 0.8,
  })) as unknown as Score[];

const items = [
  item(
    "linsesuppe",
    { meals: ["middag"], dishTypes: ["suppe"] },
    { scores: scores({ health: 80, environment: 90, welfare: 100 }) },
  ),
  item(
    "fløtesuppe",
    { meals: ["middag"], dishTypes: ["suppe"] },
    {
      allergens: { certain: ["melk"], varying: [], unknown: [] },
      scores: scores({ health: 80, environment: 40, welfare: 60 }),
    },
  ),
  item(
    "linsegryte",
    { meals: ["middag"], dishTypes: ["gryterett"] },
    { scores: scores({ health: 30 }), ingredientIds: ["ing-koriander"] },
  ),
];

const run = (
  filters: Partial<Omit<Filters, "categories">> & { categories?: Partial<RecipeCategories> } = {},
  options: {
    query?: string;
    showExcluded?: boolean;
    avoid?: "melk";
    avoidIngredient?: string;
  } = {},
) => {
  const { matching, counts } = filterRecipes(items, {
    query: options.query ?? "",
    filters: {
      ...DEFAULT_FILTERS,
      ...filters,
      categories: { ...NO_RECIPE_CATEGORIES, ...filters.categories },
    },
    exclusion: {
      excludedAllergens: options.avoid ? [options.avoid] : [],
      excludedIngredientIds: options.avoidIngredient ? [options.avoidIngredient] : [],
    },
    showExcluded: options.showExcluded ?? false,
  });
  return { titles: matching.map(({ title }) => title), counts };
};

describe("filterRecipes", () => {
  it("kombinerer kategorier med søk, og lar søket styre tallene", () => {
    const { titles, counts } = run({ categories: { dishTypes: ["suppe"] } }, { query: " Linse " });
    expect(titles).toEqual(["linsesuppe"]);
    expect(counts.dishTypes).toEqual({ suppe: 1, gryterett: 1 });
    expect(counts.meals).toEqual({ middag: 1 });
  });

  it("regner minsteskårene med i treff og tall", () => {
    expect(run({ minHealth: 50 }).counts.dishTypes).toEqual({ suppe: 2 });
    const strict = run({ minEnvironment: 60, categories: { meals: ["middag"] } });
    expect(strict.titles).toEqual(["linsesuppe"]);
    expect(strict.counts.dishTypes).toEqual({ suppe: 1 });
  });

  it("filtrerer på dyrevelferd, og tar ikke med retter uten vurdering når en grense er satt", () => {
    expect(run().titles).toEqual(["linsesuppe", "fløtesuppe", "linsegryte"]);
    expect(run({ minWelfare: 60 }).titles).toEqual(["linsesuppe", "fløtesuppe"]);
    expect(run({ minWelfare: 65 }).titles).toEqual(["linsesuppe"]);
  });

  it("bruker tallet slik det vises: 64,5 passer «minst 65», 64,4 gjør ikke det", () => {
    const close = [64.4, 64.5, 65.4].map((health) =>
      item(String(health), {}, { scores: scores({ health }) }),
    );
    const { matching } = filterRecipes(close, {
      query: "",
      filters: { ...DEFAULT_FILTERS, minHealth: 65 },
      exclusion: { excludedAllergens: [], excludedIngredientIds: [] },
      showExcluded: false,
    });
    expect(matching.map(({ title }) => title)).toEqual(["64.5", "65.4"]);
  });

  it("filtrerer på kosthold: vegetar tar med vegansk, og umerkede retter holdes utenfor", () => {
    const diets = [
      item("vegansk", {}, { diet: "vegansk" }),
      item("vegetarisk", {}, { diet: "vegetarisk" }),
      item("umerket", {}, { diet: null }),
    ];
    const chosen = (diet: Filters["diet"]) =>
      filterRecipes(diets, {
        query: "",
        filters: { ...DEFAULT_FILTERS, diet },
        exclusion: { excludedAllergens: [], excludedIngredientIds: [] },
        showExcluded: false,
      }).matching.map(({ title }) => title);
    expect(chosen(null)).toEqual(["vegansk", "vegetarisk", "umerket"]);
    expect(chosen("vegetarisk")).toEqual(["vegansk", "vegetarisk"]);
    expect(chosen("vegansk")).toEqual(["vegansk"]);
  });

  it("teller ikke retter allergen- og ingrediensvalgene skjuler, før de vises likevel", () => {
    // De skjulte er med i treffene, så siden kan si hvor mange den skjuler.
    const hidden = run({}, { avoid: "melk" });
    expect(hidden.titles).toHaveLength(3);
    expect(hidden.counts.dishTypes).toEqual({ suppe: 1, gryterett: 1 });
    expect(run({}, { avoid: "melk", showExcluded: true }).counts.dishTypes).toEqual({
      suppe: 2,
      gryterett: 1,
    });
    expect(run({}, { avoidIngredient: "ing-koriander" }).counts.dishTypes).toEqual({ suppe: 2 });
  });
});

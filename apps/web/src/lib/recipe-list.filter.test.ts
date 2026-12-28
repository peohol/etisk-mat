import { describe, expect, it } from "vitest";
import { NO_RECIPE_CATEGORIES, type RecipeCategories, type Score } from "@etisk-mat/domain";
import { filterRecipes, type Filters, type RecipeListItem } from "./recipe-list";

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
  energyPerServingKcal: null,
  categories: { ...NO_RECIPE_CATEGORIES, ...categories },
  scores: [],
  dietChips: [],
  healthValue: 80,
  searchText: title,
  ingredientIds: [],
  allergens: { certain: [], varying: [], unknown: [] },
  ...rest,
});

const environment = (value: number) =>
  [{ dimension: "environment", value, confidence: 0.8 }] as unknown as Score[];

const items = [
  item("linsesuppe", { meals: ["middag"], dishTypes: ["suppe"] }, { scores: environment(90) }),
  item(
    "fløtesuppe",
    { meals: ["middag"], dishTypes: ["suppe"] },
    { allergens: { certain: ["melk"], varying: [], unknown: [] }, scores: environment(40) },
  ),
  item(
    "linsegryte",
    { meals: ["middag"], dishTypes: ["gryterett"] },
    { healthValue: 30, ingredientIds: ["ing-koriander"] },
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
      minHealth: 0,
      minEnvironment: 0,
      minEthics: 0,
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

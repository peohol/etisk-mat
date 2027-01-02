import { describe, expect, it } from "vitest";
import {
  MEAL_SIDES,
  PORTION_REFERENCE,
  mealAdditions,
  mealComponents,
  missingComponents,
  sideComponent,
  withAdditions,
  type MealComponent,
  type MealSide,
  type MealSideId,
  type ServedWith,
} from "@etisk-mat/domain";
import { committedRecipeView, committedSiteRecipes } from "@/lib/committed-basis";
import type { RecipeView } from "@/lib/recipe-data";
import { asWholeMeal, mealComponentsOfView } from "@/lib/whole-meal";

/**
 * Kunnskaps tabell i docs/plans/hele-maltider.md, del 4: 20 middager regnet ut 01.01.2027, og tre av dem på nytt
 * 02.01.2027 etter bytte av varer (#1148). Tallene er for hele måltidet per
 * person, med standardtilbehøret: kcal, kroner, dyrevelferd og etikk.
 */
const side = (id: ServedWith["side"]): ServedWith => ({ side: id, inSource: false });
interface Row {
  missing: MealComponent[];
  meal: [kcal: number, nok: number, welfare: number, ethics: number];
}
const NEEDS_MORE: Record<string, Row> = {
  "italiensk-kyllinggryte-med-tomat-og-sopp": { missing: ["mettende"], meal: [552, 61, 71, 65] },
  "ovnsbakt-lysing-med-urter-og-pinjekjerner": { missing: ["mettende"], meal: [437, 85, 85, 78] },
  "rod-linsesuppe": { missing: ["mettende"], meal: [442, 13, 100, 82] },
  "frikadeller-av-kalv-og-svin": {
    missing: ["mettende", "gronnsaker"],
    meal: [541, 36, 72, 64],
  },
  "spro-ovnsbakt-laks-med-panko": {
    missing: ["mettende", "gronnsaker"],
    meal: [671, 78, 62, 64],
  },
  // Har så vidt nok brød, men for lite energi til å være en middag alene.
  "frittata-med-asparges": { missing: ["gronnsaker"], meal: [439, 44, 83, 72] },
  "ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker": {
    missing: ["gronnsaker"],
    meal: [607, 49, 71, 64],
  },
  "spagetti-med-laks-flotesaus-og-dill": { missing: ["gronnsaker"], meal: [665, 42, 70, 66] },
  "koshary-med-ris-linser-makaroni-og-tomatsaus": {
    missing: ["gronnsaker"],
    meal: [444, 18, 100, 83],
  },
  "ris-med-tofu-mandler-og-cashewnotter": { missing: ["gronnsaker"], meal: [590, 35, 100, 76] },
  falafel: { missing: ["gronnsaker"], meal: [554, 23, 100, 84] },
  "karrigryte-med-potet-og-kikerter": {
    missing: ["protein", "gronnsaker"],
    meal: [502, 17, 100, 83],
  },
};
const COMPLETE = [
  "auberginepanne-med-kikerter-og-brokkoli",
  "fiskegryte-med-potet-paprika-og-tomat",
  "kikertgryte-med-squash-og-peanottsmor",
  "kylling-i-folie-med-appelsin-spinat-og-cherrytomater",
  "lasagne",
  "pasta-med-spinat-og-pekannotter",
  "pasta-med-svarte-bonner-mais-og-tacokrydder",
  "ris-med-svarte-bonner-tomat-og-chili",
];

const dinners = new Map(
  committedSiteRecipes()
    .filter(
      ({ categories }) =>
        categories?.meals.includes("middag") && categories.servingRoles.includes("hovedrett"),
    )
    .map((recipe) => [recipe.slug, recipe]),
);
/** Hvert måltid brukeren kan få: ett tilbehør for hver del, standard eller alternativ. */
const combinations = (servedWith: readonly ServedWith[]): ServedWith[][] =>
  mealComponents.reduce<ServedWith[][]>(
    (meals, component) => {
      const options = servedWith
        .filter(({ side: id }) => sideComponent(id) === component)
        .map(({ alternative: _alternative, ...chosen }) => chosen);
      return options.length === 0
        ? meals
        : meals.flatMap((meal) => options.map((chosen) => [...meal, chosen]));
    },
    [[]],
  );
const scoreOf = (view: RecipeView, dimension: string) =>
  Math.round(view.scores.find((score) => score.dimension === dimension)!.value!);

describe("tilbehøret som kan regnes med", () => {
  const additions = Object.entries<MealSide>(MEAL_SIDES).filter(([, { madeOf }]) => madeOf);
  it.each(additions)("%s har pris, klima og næring", (id) => {
    const plain = { ...dinners.values().next().value!, ingredients: [] };
    const addition = mealAdditions(
      { completeFor: [], servedWith: [side(id as MealSideId)] },
      "middag",
    )!;
    const view = committedRecipeView(withAdditions(plain, addition));
    expect(view.priceMissingIngredients).toEqual([]);
    expect(view.climateMissingIngredients).toEqual([]);
    expect(view.pricePerServingNok).toBeGreaterThan(0);
    expect(view.energyPerServingKcal).toBeGreaterThan(0);
  });
});

describe("hele middager (Kunnskaps tabell 01.01.2027)", () => {
  it.each(COMPLETE)("%s har alle delene alene", (slug) => {
    const components = mealComponentsOfView(committedRecipeView(dinners.get(slug)!));
    expect(components).toEqual({ mettende: true, protein: true, gronnsaker: true });
  });

  it.each(Object.entries(NEEDS_MORE))("%s får det som mangler", (slug, row) => {
    const recipe = dinners.get(slug)!;
    expect(missingComponents(mealComponentsOfView(committedRecipeView(recipe)))).toEqual(
      row.missing,
    );
    const meal = committedRecipeView(
      withAdditions(recipe, mealAdditions(recipe.portions, "middag")!),
    );
    expect(missingComponents(mealComponentsOfView(meal))).toEqual([]);
    expect([
      Math.round(meal.energyPerServingKcal!),
      Math.round(meal.pricePerServingNok!),
      scoreOf(meal, "welfare"),
      scoreOf(meal, "ethics"),
    ]).toEqual(row.meal);
  });

  it.each(Object.keys(NEEDS_MORE))("%s er en hel middag med hvert av alternativene", (slug) => {
    const recipe = dinners.get(slug)!;
    for (const servedWith of combinations(recipe.portions!.servedWith!)) {
      const additions = mealAdditions({ ...recipe.portions, servedWith }, "middag")!;
      const meal = committedRecipeView(withAdditions(recipe, additions));
      const name = servedWith.map(({ side: id }) => id).join(" og ");
      expect(missingComponents(mealComponentsOfView(meal)), name).toEqual([]);
      const { low, high } = PORTION_REFERENCE.meals.middag;
      expect(meal.energyPerServingKcal, name).toBeGreaterThanOrEqual(low);
      expect(meal.energyPerServingKcal, name).toBeLessThanOrEqual(high);
    }
  });

  it("følger med visningen som eget måltid, og lar rettens egne tall stå", () => {
    const stew = dinners.get("italiensk-kyllinggryte-med-tomat-og-sopp")!;
    const portions = { ...stew.portions!, servedWith: [side("ris")] };
    const view = committedRecipeView({ ...stew, portions });
    // Kunnskaps tabell: 58 og 61 uten ris, 71 og 65 med.
    expect([scoreOf(view, "welfare"), scoreOf(view, "ethics")]).toEqual([58, 61]);
    const meal = asWholeMeal(view);
    expect([scoreOf(meal, "welfare"), scoreOf(meal, "ethics")]).toEqual([71, 65]);
    expect(meal.slug).toBe(view.slug);
    expect(view.wholeMeal?.additions.map(({ label }) => label)).toEqual(["ris"]);

    const alone = committedRecipeView(dinners.get("lasagne")!);
    expect(asWholeMeal(alone)).toBe(alone);
    const asSide = { ...stew.categories!, servingRoles: ["tilbehor" as const] };
    expect(committedRecipeView({ ...stew, portions, categories: asSide }).wholeMeal).toBe(
      undefined,
    );
  });

  it("lar kcal-målet gjelde hele måltidet, også når retten er et måltid alene", () => {
    const koshary = dinners.get("koshary-med-ris-linser-makaroni-og-tomatsaus")!;
    const portions = { ...koshary.portions!, servedWith: [side("gulrot")] };
    expect(portions.completeFor).toContain("middag");
    const { personalPortion, wholeMeal } = committedRecipeView({ ...koshary, portions });
    // Kunnskaps tabell: 464 kcal med gulrot. 100 g gulrot er 36 kcal.
    expect(Math.round(wholeMeal!.personalPortion!.mealKcal)).toBe(464);
    expect(personalPortion!.mealKcal).toBeLessThan(440);
    expect(wholeMeal!.personalPortion!.maxFactor).toBe(personalPortion!.maxFactor);
  });

  it("tar med allergenene i tilbehøret", () => {
    const soup = dinners.get("rod-linsesuppe")!;
    const gluten = (view: RecipeView) => JSON.stringify(view.allergens).includes("gluten");
    const withBread = withAdditions(
      soup,
      mealAdditions({ ...soup.portions, servedWith: [side("brod")] }, "middag")!,
    );
    expect(gluten(committedRecipeView(soup))).toBe(false);
    expect(gluten(committedRecipeView(withBread))).toBe(true);
  });
});

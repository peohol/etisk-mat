import { describe, expect, it } from "vitest";
import {
  MEAL_SIDES,
  mealAdditions,
  missingComponents,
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
 * Kunnskaps tabell i docs/plans/hele-maltider.md, del 4: 20 middager regnet ut 01.01.2027. Tallene er for hele måltidet per
 * person: kcal, kroner, dyrevelferd og etikk.
 */
const side = (id: ServedWith["side"], grams?: number): ServedWith => ({
  side: id,
  inSource: false,
  ...(grams === undefined ? {} : { grams }),
});
interface Row {
  missing: MealComponent[];
  add: ServedWith[];
  meal: [kcal: number, nok: number, welfare: number, ethics: number];
  stillMissing?: MealComponent[];
}
const NEEDS_MORE: Record<string, Row> = {
  "italiensk-kyllinggryte-med-tomat-og-sopp": {
    missing: ["mettende"],
    add: [side("ris")],
    meal: [557, 63, 72, 65],
  },
  "ovnsbakt-lysing-med-urter-og-pinjekjerner": {
    missing: ["mettende"],
    add: [side("poteter")],
    meal: [437, 85, 85, 78],
  },
  "rod-linsesuppe": { missing: ["mettende"], add: [side("brod")], meal: [442, 13, 100, 82] },
  "frikadeller-av-kalv-og-svin": {
    missing: ["mettende", "gronnsaker"],
    add: [side("poteter"), side("kal")],
    meal: [541, 49, 72, 64],
  },
  "spro-ovnsbakt-laks-med-panko": {
    missing: ["mettende", "gronnsaker"],
    add: [side("poteter"), side("gulrot")],
    meal: [670, 72, 62, 64],
  },
  // Har så vidt nok brød, men for lite energi til å være en middag alene.
  "frittata-med-asparges": {
    missing: ["gronnsaker"],
    add: [side("brod", 40), side("gulrot")],
    meal: [452, 41, 83, 73],
  },
  "ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker": {
    missing: ["gronnsaker"],
    add: [side("gulrot")],
    meal: [628, 47, 72, 66],
  },
  "spagetti-med-laks-flotesaus-og-dill": {
    missing: ["gronnsaker"],
    add: [side("gulrot")],
    meal: [673, 42, 71, 65],
  },
  "koshary-med-ris-linser-makaroni-og-tomatsaus": {
    missing: ["gronnsaker"],
    add: [side("gulrot")],
    meal: [464, 13, 100, 84],
  },
  "ris-med-tofu-mandler-og-cashewnotter": {
    missing: ["gronnsaker"],
    add: [side("gulrot")],
    meal: [589, 29, 100, 75],
  },
  falafel: { missing: ["gronnsaker"], add: [side("gulrot")], meal: [567, 19, 100, 84] },
  "karrigryte-med-potet-og-kikerter": {
    missing: ["protein", "gronnsaker"],
    add: [side("gulrot")],
    meal: [462, 15, 100, 80],
    stillMissing: ["protein"],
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
    const additions = mealAdditions({ ...recipe.portions, servedWith: row.add }, "middag")!;
    expect(additions).toHaveLength(row.add.length);
    const meal = committedRecipeView(withAdditions(recipe, additions));
    expect(missingComponents(mealComponentsOfView(meal))).toEqual(row.stillMissing ?? []);
    expect([
      Math.round(meal.energyPerServingKcal!),
      Math.round(meal.pricePerServingNok!),
      scoreOf(meal, "welfare"),
      scoreOf(meal, "ethics"),
    ]).toEqual(row.meal);
  });

  it("følger med visningen som eget måltid, og lar rettens egne tall stå", () => {
    const stew = dinners.get("italiensk-kyllinggryte-med-tomat-og-sopp")!;
    const portions = { ...stew.portions!, servedWith: [side("ris")] };
    const view = committedRecipeView({ ...stew, portions });
    // Kunnskaps tabell: 59 og 61 uten ris, 72 og 65 med.
    expect([scoreOf(view, "welfare"), scoreOf(view, "ethics")]).toEqual([59, 61]);
    const meal = asWholeMeal(view);
    expect([scoreOf(meal, "welfare"), scoreOf(meal, "ethics")]).toEqual([72, 65]);
    expect(meal.slug).toBe(view.slug);
    expect(view.wholeMeal?.additions.map(({ label }) => label)).toEqual(["ris"]);

    const alone = committedRecipeView(dinners.get("lasagne")!);
    expect(asWholeMeal(alone)).toBe(alone);
    const asSide = { ...stew.categories!, servingRoles: ["tilbehor" as const] };
    expect(committedRecipeView({ ...stew, portions, categories: asSide }).wholeMeal).toBe(
      undefined,
    );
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

import { describe, expect, it } from "vitest";
import type { Recipe, RecipeDiet, ServedWith } from "@etisk-mat/domain";
import { committedRecipeView, committedSiteRecipes } from "@/lib/committed-basis";
import type { ExclusionPrefs } from "@/lib/exclusions";
import { plannedSides } from "./sides";

const SOUP = committedSiteRecipes().find(({ slug }) => slug === "rod-linsesuppe")!;
const servedWith: ServedWith[] = [
  { side: "brod", inSource: true, purpose: "servering" },
  { side: "ris", inSource: false, purpose: "servering", alternative: true },
  { side: "gulrot", inSource: false, purpose: "ernaering" },
  { side: "kal", inSource: false, purpose: "ernaering", alternative: true },
];
const soup: Recipe = { ...SOUP, portions: { ...SOUP.portions!, completeFor: [], servedWith } };

const planned = (sides: string[] | null = null) =>
  ({ recipeId: soup.id, meal: "middag", sides, leftoversOf: null }) as const;
const sidesFor = (
  avoided: Partial<ExclusionPrefs> = {},
  recipe = soup,
  diet: RecipeDiet | null = null,
) =>
  plannedSides(
    { recipeById: new Map([[recipe.id, recipe]]), viewOf: committedRecipeView },
    { excludedAllergens: [], excludedIngredientIds: [], ...avoided },
    diet,
  );
const namesOf = (part: ReturnType<ReturnType<typeof sidesFor>["sidesOf"]>) =>
  part?.additions.map(({ side }) => side);

describe("tilbehøret til en planlagt rett", () => {
  it("er standarden, eller det brukeren har valgt", () => {
    expect(namesOf(sidesFor().sidesOf(planned()))).toEqual(["brod", "gulrot"]);
    expect(namesOf(sidesFor().sidesOf(planned(["kal"])))).toEqual(["kal"]);
    expect(sidesFor().sidesOf(planned([]))).toBeUndefined();
  });

  it("bytter ut det brukeren ikke tåler eller unngår, også når det var valgt før", () => {
    const glutenFree = sidesFor({ excludedAllergens: ["gluten"] });
    expect(namesOf(glutenFree.sidesOf(planned()))).toEqual(["ris", "gulrot"]);
    expect(namesOf(glutenFree.sidesOf(planned(["brod"])))).toEqual(["ris", "gulrot"]);
    expect(glutenFree.choicesOf(planned())[0]!.options.map(({ side }) => side)).toEqual(["ris"]);
    const noCarrot = sidesFor({ excludedIngredientIds: ["ing-mvt-gulrot"] });
    expect(namesOf(noCarrot.sidesOf(planned()))).toEqual(["brod", "kal"]);
  });

  it("velger det som passer til kostholdet først, men lar brukeren velge noe annet", () => {
    // Loff kan inneholde melk, så den er ikke sikkert vegansk. Risen er det.
    const vegan = sidesFor({}, soup, "vegansk");
    expect(namesOf(vegan.sidesOf(planned()))).toEqual(["ris", "gulrot"]);
    expect(vegan.mealOf(planned())!.view.diet).toBe("vegansk");
    expect(namesOf(vegan.sidesOf(planned(["brod", "gulrot"])))).toEqual(["brod", "gulrot"]);
    // Finnes det ikke noe som passer, står standarden. Da er ikke måltidet vegansk.
    const onlyBread = { ...soup, portions: { ...soup.portions!, servedWith: [servedWith[0]!] } };
    const [meal] = [sidesFor({}, onlyBread, "vegansk").mealOf(planned())!];
    expect(meal.additions.map(({ side }) => side)).toEqual(["brod"]);
    expect(meal.view.diet).not.toBe("vegansk");
  });

  it("har mengder til like mange porsjoner som oppskriften, for seg og i hele måltidet", () => {
    const { view } = sidesFor().sidesOf(planned())!;
    // 80 g brød og 100 g gulrot til hver.
    expect(view.ingredientContributions.map(({ grams }) => grams)).toEqual([
      80 * soup.servings,
      100 * soup.servings,
    ]);
    const meal = sidesFor().mealOf(planned())!.view;
    const dish = committedRecipeView(soup);
    expect(meal.ingredientContributions).toHaveLength(dish.ingredientContributions.length + 2);
    expect(meal.energyPerServingKcal!).toBeCloseTo(
      dish.energyPerServingKcal! + view.energyPerServingKcal!,
    );
  });

  it("regner kcal-målet av hele måltidet, og av retten alene når brukeren ikke vil ha tilbehør", () => {
    const own = committedRecipeView(soup).personalPortion!;
    const { personalPortion } = sidesFor().portionOf(planned())!;
    expect(personalPortion!.mealKcal).toBe(sidesFor().mealOf(planned())!.view.energyPerServingKcal);
    expect(personalPortion!.maxFactor).toBe(own.maxFactor);
    expect(sidesFor().portionOf(planned([]))).toBeUndefined();
  });

  it("finnes ikke til rester, eller til noe som ikke er en hovedrett", () => {
    const leftoversOf = { dishId: "d", date: "2027-01-01", cooked: null, eaten: null };
    expect(sidesFor().choicesOf({ ...planned(), leftoversOf })).toEqual([]);
    const side = { ...soup, categories: { ...soup.categories!, servingRoles: ["tilbehor"] } };
    expect(sidesFor({}, side as Recipe).sidesOf(planned())).toBeUndefined();
  });
});

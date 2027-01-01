import {
  additionLines,
  allowedChoices,
  chosenAdditions,
  dietSatisfies,
  isMainDish,
  isWholeMeal,
  preferredChoices,
  sideChoices,
  withAdditions,
  type MealAddition,
  type PlannedDish,
  type Recipe,
  type RecipeDiet,
  type SideChoice,
} from "@etisk-mat/domain";
import { hasAnyExclusion, isRecipeExcluded, type ExclusionPrefs } from "@/lib/exclusions";
import type { MealSource, RecipeView } from "@/lib/recipe-data";
import { mealPortion } from "@/lib/whole-meal";

/* Tilbehøret til rettene i kalenderen: det brukeren har valgt, ellers standarden som passer for dem. */

type DishWithSides = Pick<PlannedDish, "recipeId" | "meal" | "sides" | "leftoversOf">;

/** En del av måltidet, eller hele, regnet som en oppskrift. */
export interface MealPart {
  additions: MealAddition[];
  view: RecipeView;
}

export interface PlannedSides {
  /** Det brukeren kan velge mellom. Uten det de unngår. Tom når retten ikke har tilbehør. */
  choicesOf: (dish: DishWithSides) => SideChoice[];
  /** Bare tilbehøret, med mengder til like mange porsjoner som oppskriften. */
  sidesOf: (dish: DishWithSides) => MealPart | undefined;
  /** Hele måltidet slik det er valgt. */
  mealOf: (dish: DishWithSides) => MealPart | undefined;
  /** Det kcal-målet deles på for retten med tilbehøret. Uten tilbehør gjelder rettens eget, som på oppskriftssiden. */
  portionOf: (dish: DishWithSides) => Pick<RecipeView, "personalPortion"> | undefined;
  /** Er retten et helt måltid med det tilbehøret (`isWholeMeal`)? */
  isWhole: (dish: DishWithSides) => boolean;
}

export function plannedSides(
  { recipeById, viewOf }: MealSource,
  avoided: ExclusionPrefs,
  /** Kostholdet brukeren følger fast. Tilbehør som passer til det, velges foran standarden. */
  diet: RecipeDiet | null = null,
): PlannedSides {
  const views = new Map<string, RecipeView>();
  /** Tilbehøret alene, som en oppskrift. Samme regler for allergener, mengder og priser gjelder som for andre retter. */
  const viewOfSides = (recipe: Recipe, additions: readonly MealAddition[]): RecipeView => {
    const key = `${recipe.id}:${additions.map(({ side, grams }) => `${side}=${grams}`).join()}`;
    const known = views.get(key);
    if (known) return known;
    const { portions: _portions, ...dish } = recipe;
    const view = viewOf({ ...dish, ingredients: additionLines(additions, recipe.servings) });
    views.set(key, view);
    return view;
  };
  const isAllowed = (recipe: Recipe) => (addition: MealAddition) => {
    if (!hasAnyExclusion(avoided)) return true;
    const { allergens, allIngredients } = viewOfSides(recipe, [addition]);
    return !isRecipeExcluded(
      { allergens, ingredientIds: allIngredients.map(({ id }) => id) },
      avoided,
    );
  };

  const choicesFor = (recipe: Recipe, { meal }: DishWithSides): SideChoice[] => {
    const allowed = allowedChoices(
      (isMainDish(recipe) && sideChoices(recipe.portions, meal)) || [],
      isAllowed(recipe),
    );
    return diet
      ? preferredChoices(allowed, (addition) =>
          dietSatisfies(viewOfSides(recipe, [addition]).diet, diet),
        )
      : allowed;
  };
  /** Retten og det som er valgt til den. Rester er alt laget med sitt tilbehør. */
  const chosenFor = (dish: DishWithSides) => {
    const recipe = dish.leftoversOf ? undefined : recipeById.get(dish.recipeId);
    const additions = recipe ? chosenAdditions(choicesFor(recipe, dish), dish.sides) : [];
    return recipe && additions.length > 0 ? { recipe, additions } : undefined;
  };

  const mealOf = (dish: DishWithSides): MealPart | undefined => {
    const chosen = chosenFor(dish);
    if (!chosen) return undefined;
    const { recipe, additions } = chosen;
    return { additions, view: viewOf(withAdditions(recipe, additions)) };
  };

  return {
    choicesOf: (dish) => {
      const recipe = dish.leftoversOf ? undefined : recipeById.get(dish.recipeId);
      return recipe ? choicesFor(recipe, dish) : [];
    },
    sidesOf: (dish) => {
      const chosen = chosenFor(dish);
      if (!chosen) return undefined;
      const { recipe, additions } = chosen;
      return { additions, view: viewOfSides(recipe, additions) };
    },
    mealOf,
    portionOf: (dish) => {
      const recipe = recipeById.get(dish.recipeId);
      const meal = mealOf(dish);
      return recipe && meal
        ? { personalPortion: mealPortion(viewOf(recipe), meal.view.energyPerServingKcal) }
        : undefined;
    },
    isWhole: (dish) =>
      isWholeMeal(
        recipeById.get(dish.recipeId)?.portions,
        dish.meal,
        chosenFor(dish)?.additions ?? [],
      ),
  };
}

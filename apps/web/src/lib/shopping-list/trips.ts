// Handlelista som følger av måltidskalenderen, delt på handleturene. Ren logikk, uten oppslag.

import {
  INGREDIENT_CATEGORY_LABELS_NB,
  IngredientCategory,
  purchased,
  shoppingTrips,
  type IsoDate,
  type PlannedDish,
  type ShoppingNeed,
  type ShoppingPurchase,
  type ShoppingTrip,
} from "@etisk-mat/domain";
import type { RecipeView } from "@/lib/recipe-data";
import {
  aggregateShoppingList,
  scaleContribution,
  type ShoppingContribution,
  type ShoppingItem,
  type ShoppingListView,
} from "./aggregate";
import { ingredientMeta, viewContributions } from "./contributions";

export type ShoppingRecipe = Pick<
  RecipeView,
  "id" | "slug" | "title" | "servings" | "ingredients" | "ingredientContributions"
>;

export interface TripDish {
  id: string;
  date: IsoDate;
  /** Null når oppskriften ikke lenger er synlig. Da er varene ikke med. */
  recipe: Pick<RecipeView, "slug" | "title"> | null;
}

export interface CalendarTrip extends ShoppingTrip {
  dishes: TripDish[];
  /** Det som må handles. */
  list: ShoppingListView;
  /** Varer brukeren har sagt at de har hjemme. Vi vet ikke hvor mye, så de skal sjekkes. */
  atHome: ShoppingListView;
  /** Hva hver rett trenger, per vare. Det er dette et kryss gjelder. */
  needs: Record<string, ShoppingNeed[]>;
  /** Kryssene på varer det trengs mer av. Dit går lista tilbake når et nytt kryss angres. */
  alreadyBought: Record<string, ShoppingPurchase[]>;
}

export const itemsOf = ({ groups }: ShoppingListView): ShoppingItem[] =>
  groups.flatMap(({ items }) => items);

/** Bare retter som skal lages. Rester er alt handlet, og en laget rett trenger ikke mer. */
export const needsShopping = ({ cooked, leftoversOf }: PlannedDish): boolean =>
  !cooked && !leftoversOf;

/** Det som skal handles til én rett. Alle mengder på handlelista fra kalenderen kommer herfra. */
const linesFor = (recipe: ShoppingRecipe, servings: number | null): ShoppingContribution[] => {
  const scale = (servings ?? recipe.servings) / recipe.servings;
  return viewContributions(recipe).map((line) => scaleContribution(line, scale));
};

export function calendarTrips({
  today,
  weekdays,
  dishes,
  recipeById,
  purchases,
  pantry,
}: {
  today: IsoDate;
  weekdays: readonly number[];
  dishes: readonly PlannedDish[];
  recipeById: ReadonlyMap<string, ShoppingRecipe>;
  purchases: readonly ShoppingPurchase[];
  pantry: ReadonlySet<string>;
}): CalendarTrip[] {
  const toShop = dishes.filter(needsShopping);
  return shoppingTrips(today, weekdays).flatMap((trip): CalendarTrip[] => {
    const ofTheTrip = toShop
      .filter(({ date }) => date >= trip.from && date <= trip.to)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (ofTheTrip.length === 0) return [];

    const known = ofTheTrip.flatMap((dish) => {
      const recipe = recipeById.get(dish.recipeId);
      if (!recipe) return [];
      return [{ dish, recipe, lines: linesFor(recipe, dish.portions.servings) }];
    });
    const metaById = ingredientMeta(known.map(({ recipe }) => recipe));
    const summarize = (
      contributions: readonly ShoppingContribution[],
      checkedIngredientIds: ReadonlySet<string> = new Set(),
      boughtGramsById?: ReadonlyMap<string, number>,
    ) =>
      aggregateShoppingList({
        contributions,
        metaById,
        checkedIngredientIds,
        boughtGramsById,
        categoryOrder: IngredientCategory.options,
        categoryLabels: INGREDIENT_CATEGORY_LABELS_NB,
      });

    const needs: Record<string, ShoppingNeed[]> = {};
    for (const { dish, lines } of known) {
      for (const { ingredientId, grams = null } of itemsOf(summarize(lines))) {
        (needs[ingredientId] ??= []).push({ dishId: dish.id, ingredientId, grams });
      }
    }
    const checked = new Set<string>();
    const bought = new Map<string, number>();
    const alreadyBought: Record<string, ShoppingPurchase[]> = {};
    for (const [ingredientId, needed] of Object.entries(needs)) {
      const { covered, grams } = purchased(needed, purchases);
      if (covered) {
        checked.add(ingredientId);
        continue;
      }
      if (grams > 0) bought.set(ingredientId, grams);
      const earlier = purchases.filter(
        (purchase) =>
          purchase.ingredientId === ingredientId &&
          needed.some(({ dishId }) => dishId === purchase.dishId),
      );
      if (earlier.length > 0) alreadyBought[ingredientId] = earlier;
    }

    const lines = known.flatMap((dish) => dish.lines);
    const isAtHome = ({ ingredientId }: ShoppingContribution) => pantry.has(ingredientId);
    return [
      {
        ...trip,
        dishes: ofTheTrip.map(({ id, date, recipeId }) => {
          const recipe = recipeById.get(recipeId);
          return { id, date, recipe: recipe ? { slug: recipe.slug, title: recipe.title } : null };
        }),
        list: summarize(
          lines.filter((line) => !isAtHome(line)),
          checked,
          bought,
        ),
        atHome: summarize(lines.filter(isAtHome), checked, bought),
        needs,
        alreadyBought,
      },
    ];
  });
}

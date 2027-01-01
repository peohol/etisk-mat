// Handlelista som følger av måltidskalenderen, delt på handleturene. Ren logikk, uten oppslag.

import {
  INGREDIENT_CATEGORY_LABELS_NB,
  IngredientCategory,
  purchased,
  shoppingTrips,
  type IsoDate,
  type MealAddition,
  type PlannedDish,
  type QuantityMode,
  type ShoppingNeed,
  type ShoppingPurchase,
  type ShoppingTrip,
} from "@etisk-mat/domain";
import type { QuantityRecipe } from "@/lib/practical-quantities";
import { recipeScale } from "@/lib/personal-portion";
import type { RecipeView } from "@/lib/recipe-data";
import {
  aggregateShoppingList,
  type ShoppingContribution,
  type ShoppingItem,
  type ShoppingListView,
} from "./aggregate";
import { ingredientMeta, recipeContributions } from "./contributions";

export type ShoppingRecipe = Pick<
  RecipeView,
  "id" | "slug" | "title" | "servings" | "personalPortion"
> &
  QuantityRecipe;

/** Tilbehøret til en rett, som en egen oppskrift. */
export interface ShoppingSides {
  additions: readonly Pick<MealAddition, "label">[];
  view: QuantityRecipe;
}

export interface TripDish {
  id: string;
  date: IsoDate;
  /** Null når oppskriften ikke lenger er synlig. Da er varene ikke med. */
  recipe: Pick<RecipeView, "slug" | "title"> | null;
  /** Navnene på tilbehøret som handles til retten. */
  sides: string[];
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

export function calendarTrips({
  today,
  weekdays,
  dishes,
  recipeById,
  sidesOf = () => undefined,
  portionOf = () => undefined,
  purchases,
  pantry,
  quantityMode,
  targetKcal,
}: {
  today: IsoDate;
  weekdays: readonly number[];
  dishes: readonly PlannedDish[];
  recipeById: ReadonlyMap<string, ShoppingRecipe>;
  /** Tilbehøret til retten, med mengder til like mange porsjoner som oppskriften. */
  sidesOf?: (dish: PlannedDish) => ShoppingSides | undefined;
  /** Det kcal-målet deles på når retten har tilbehør. */
  portionOf?: (dish: PlannedDish) => Pick<ShoppingRecipe, "personalPortion"> | undefined;
  purchases: readonly ShoppingPurchase[];
  pantry: ReadonlySet<string>;
  /** Om brukeren vil ha praktiske eller nøyaktige mengder. */
  quantityMode?: QuantityMode | undefined;
  /** Brukerens faste kcal-mål. */
  targetKcal?: number | null;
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
      // Et kcal-mål gjelder måltidet som er planlagt. Mengdene er de samme som i forslaget og i matlagingen.
      const scale = recipeScale(
        { ...recipe, ...(targetKcal ? portionOf(dish) : undefined) },
        dish.portions.servings ?? recipe.servings,
        targetKcal,
      );
      // Tilbehøret regnes for seg, så avrundingen av rettens mengder ikke påvirkes av det.
      const sides = sidesOf(dish);
      const parts = sides ? [recipe, sides.view] : [recipe];
      const lines = parts.flatMap((part) => recipeContributions(part, scale, quantityMode));
      return [{ dish, parts, lines }];
    });
    const metaById = ingredientMeta(known.flatMap(({ parts }) => parts));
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
    const list = summarize(
      lines.filter((line) => !isAtHome(line)),
      checked,
      bought,
    );
    const atHome = summarize(lines.filter(isAtHome), checked, bought);
    // Et kryss som alt gjelder hele varen, har ikke noe tidligere å gå tilbake til når det tas bort.
    for (const { ingredientId, checked: isBought } of [...itemsOf(list), ...itemsOf(atHome)])
      if (isBought) delete alreadyBought[ingredientId];
    return [
      {
        ...trip,
        dishes: ofTheTrip.map((dish) => {
          const { id, date, recipeId } = dish;
          const recipe = recipeById.get(recipeId);
          return {
            id,
            date,
            recipe: recipe ? { slug: recipe.slug, title: recipe.title } : null,
            sides: sidesOf(dish)?.additions.map(({ label }) => label) ?? [],
          };
        }),
        list,
        atHome,
        needs,
        alreadyBought,
      },
    ];
  });
}

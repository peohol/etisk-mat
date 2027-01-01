// Handlelista som følger av måltidskalenderen, delt på handleturene. Ren logikk, uten oppslag.

import {
  INGREDIENT_CATEGORY_LABELS_NB,
  IngredientCategory,
  daysBetween,
  purchased,
  shoppingTrips,
  unitCount,
  addDays,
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
  type OpenPack,
  type ShoppingContribution,
  type ShoppingItem,
  type ShoppingListView,
} from "./aggregate";
import { ingredientMeta, mealContributions } from "./contributions";
import {
  openedOn,
  stockOf,
  trackedNeeds,
  useAfter,
  usesOf,
  type DatedUse,
  type PackageChoices,
  type PackagedNeed,
} from "./packaged";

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

/** Det som blir igjen av en åpnet pakke, og som ingen planlagt rett bruker i tide. */
export interface Surplus {
  ingredientId: string;
  name: string;
  amount: {
    quantity: number;
    unit: "g" | "ml" | "stk";
    /** Vekten er uten væsken i pakken. */
    isDrained?: true;
  };
  /** Siste dag det kan planlegges brukt. Et anslag. */
  until: IsoDate;
}

export interface CalendarTrip extends ShoppingTrip {
  dishes: TripDish[];
  /** Det som må handles. */
  list: ShoppingListView;
  /** Varer brukeren har sagt at de har hjemme, og rester av åpnede pakker. Vi vet ikke hvor mye, så de skal sjekkes. */
  atHome: ShoppingListView;
  /** Hva hver rett trenger, per vare. Det er dette et kryss gjelder. */
  needs: Record<string, ShoppingNeed[]>;
  /** Kryssene på varer det trengs mer av. Dit går lista tilbake når et nytt kryss angres. */
  alreadyBought: Record<string, ShoppingPurchase[]>;
  /** Det som blir til overs når rettene er laget. */
  surplus: Surplus[];
}

/** Hva som er igjen i en åpen pakke, i enheten den måles i. */
function surplusAmount(
  packages: number,
  { pack, isDrained }: Pick<PackagedNeed, "pack" | "isDrained">,
): Surplus["amount"] {
  if (isDrained && pack?.drainedGrams)
    return { quantity: packages * pack.drainedGrams, unit: "g", isDrained };
  if (pack?.netGrams) return { quantity: packages * pack.netGrams, unit: "g" };
  if (pack?.netMl) return { quantity: packages * pack.netMl, unit: "ml" };
  return { quantity: packages, unit: "stk" };
}

export const itemsOf = ({ groups }: ShoppingListView): ShoppingItem[] =>
  groups.flatMap(({ items }) => items);

/** Bare retter som skal lages. Rester er alt handlet, og en laget rett trenger ikke mer. */
export const needsShopping = ({ cooked, leftoversOf }: PlannedDish): boolean =>
  !cooked && !leftoversOf;

/** Det er ikke verdt å si fra om en mindre del av en pakke enn dette. */
const SMALLEST_SURPLUS = 0.1;

type DishUse = DatedUse & {
  dishId: string;
  /** Alt retten trenger, også det som ikke kan regnes i pakker. */
  ingredientIds: readonly string[];
};

/**
 * Hva åpnede pakker gjør med én handletur, og hva som blir til overs etter den. `plainCount` er antallet lista viser når
 * den ikke tar hensyn til åpnede pakker.
 */
function packagesOnTrip(
  dishIds: readonly string[],
  all: readonly DishUse[],
  { keepsDaysOf, checkDateOf }: Pick<PackageChoices, "keepsDaysOf" | "checkDateOf">,
  plainCount: ReadonlyMap<string, number>,
): {
  openPacks: Map<string, OpenPack & { coversAll: boolean }>;
  surplus: Omit<Surplus, "name">[];
} {
  const ofTheTrip = all.filter(({ dishId }) => dishIds.includes(dishId));
  const last = Math.max(...ofTheTrip.map(({ day }) => day));
  const others = all.filter(({ dishId }) => !dishIds.includes(dishId));
  const earlier = others.filter(({ day }) => day <= last);
  const later = others.filter(({ day }) => day > last);
  const dates = new Map(all.map(({ day, date }) => [day, date]));
  const needs = new Map(ofTheTrip.flatMap((meal) => [...meal.needs]));

  const openPacks = new Map<string, OpenPack & { coversAll: boolean }>();
  const surplus: Omit<Surplus, "name">[] = [];
  for (const [ingredientId, need] of needs) {
    // Oppgir en av rettene ikke mengden, vet vi ikke hva som er igjen.
    const isMeasured = ofTheTrip.every(
      (dish) => dish.needs.has(ingredientId) || !dish.ingredientIds.includes(ingredientId),
    );
    if (!isMeasured) continue;
    const keepsDays = keepsDaysOf(ingredientId)!;
    const stock = stockOf(need, keepsDays);
    const { rest, buy, open, expired } = useAfter(ingredientId, ofTheTrip, earlier, stock);
    const extra = Math.round(buy - (plainCount.get(ingredientId) ?? buy));
    const saves = buy < useAfter(ingredientId, ofTheTrip, [], stock).buy;
    if (extra !== 0 || saves)
      openPacks.set(ingredientId, {
        restFrom: saves && rest ? dates.get(rest.since)! : null,
        ...(checkDateOf?.(ingredientId) ? { checkDate: true as const } : {}),
        extra,
        coversAll: buy === 0,
      });
    const isUsed = open && usesOf(ingredientId, later).some(({ day }) => day <= open.until);
    for (const { amount, since } of open && !isUsed ? [...expired, open] : expired)
      if (amount >= SMALLEST_SURPLUS)
        surplus.push({
          ingredientId,
          amount: surplusAmount(amount, need),
          until: addDays(dates.get(since)!, keepsDays),
        });
  }
  return { openPacks, surplus };
}

export function calendarTrips({
  today,
  weekdays,
  dishes,
  recipeById,
  sidesOf = () => undefined,
  portionOf = () => undefined,
  purchases,
  pantry,
  keepsDaysOf,
  checkDateOf,
  quantityMode,
  targetKcal,
}: PackageChoices & {
  today: IsoDate;
  weekdays: readonly number[];
  /** Rettene som skal lages. De som alt er laget, kan ha åpnet en pakke det er noe igjen av. */
  dishes: readonly PlannedDish[];
  recipeById: ReadonlyMap<string, ShoppingRecipe>;
  /** Tilbehøret til retten, med mengder til like mange porsjoner som oppskriften. */
  sidesOf?: (dish: PlannedDish) => ShoppingSides | undefined;
  /** Det kcal-målet deles på når retten har tilbehør. */
  portionOf?: (dish: PlannedDish) => Pick<ShoppingRecipe, "personalPortion"> | undefined;
  purchases: readonly ShoppingPurchase[];
  /** Om brukeren vil ha praktiske eller nøyaktige mengder. */
  quantityMode?: QuantityMode | undefined;
  /** Brukerens faste kcal-mål. */
  targetKcal?: number | null;
}): CalendarTrip[] {
  const toShop = dishes.filter(needsShopping);
  const partsOf = (dish: PlannedDish) => {
    const recipe = recipeById.get(dish.recipeId);
    if (!recipe) return null;
    // Et kcal-mål gjelder måltidet som er planlagt. Mengdene er de samme som i forslaget og i matlagingen.
    const scale = recipeScale(
      { ...recipe, ...(targetKcal ? portionOf(dish) : undefined) },
      dish.portions.servings ?? recipe.servings,
      targetKcal,
    );
    const sides = sidesOf(dish);
    const parts = sides ? [recipe, sides.view] : [recipe];
    return { dish, parts, lines: mealContributions(parts, scale, quantityMode) };
  };
  const packageUses = dishes.flatMap((dish): DishUse[] => {
    const date = openedOn(dish, today);
    const lines = date && partsOf(dish)?.lines;
    return date && lines
      ? [
          {
            dishId: dish.id,
            ingredientIds: lines
              .filter(({ estimate }) => estimate !== "calculation")
              .map(({ ingredientId }) => ingredientId),
            date,
            day: daysBetween(today, date),
            needs: trackedNeeds(lines, { keepsDaysOf, pantry }),
          },
        ]
      : [];
  });
  return shoppingTrips(today, weekdays).flatMap((trip): CalendarTrip[] => {
    const ofTheTrip = toShop
      .filter(({ date }) => date >= trip.from && date <= trip.to)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (ofTheTrip.length === 0) return [];

    const known = ofTheTrip.flatMap((dish) => {
      const parts = partsOf(dish);
      return parts ? [parts] : [];
    });
    const metaById = ingredientMeta(known.flatMap(({ parts }) => parts));
    const summarize = (
      contributions: readonly ShoppingContribution[],
      checkedIngredientIds: ReadonlySet<string> = new Set(),
      boughtGramsById?: ReadonlyMap<string, number>,
      openPacks?: ReadonlyMap<string, OpenPack>,
    ) =>
      aggregateShoppingList({
        contributions,
        metaById,
        checkedIngredientIds,
        boughtGramsById,
        openPacks,
        categoryOrder: IngredientCategory.options,
        categoryLabels: INGREDIENT_CATEGORY_LABELS_NB,
      });

    const needs: Record<string, ShoppingNeed[]> = {};
    for (const { dish, lines } of known) {
      for (const { ingredientId, grams = null } of itemsOf(summarize(lines))) {
        (needs[ingredientId] ??= []).push({ dishId: dish.id, ingredientId, grams });
      }
    }
    /** Varene som er krysset av, og om krysset betyr at brukeren har dem hjemme. */
    const checkedAtHome = new Map<string, boolean>();
    const bought = new Map<string, number>();
    const alreadyBought: Record<string, ShoppingPurchase[]> = {};
    for (const [ingredientId, needed] of Object.entries(needs)) {
      const { covered, grams } = purchased(needed, purchases);
      const earlier = purchases.filter(
        (purchase) =>
          purchase.ingredientId === ingredientId &&
          needed.some(({ dishId }) => dishId === purchase.dishId),
      );
      if (covered) {
        checkedAtHome.set(
          ingredientId,
          earlier.every(({ atHome }) => atHome),
        );
        continue;
      }
      if (grams > 0) bought.set(ingredientId, grams);
      if (earlier.length > 0) alreadyBought[ingredientId] = earlier;
    }

    const lines = known.flatMap((dish) => dish.lines);
    const { openPacks, surplus } = packagesOnTrip(
      ofTheTrip.map(({ id }) => id),
      packageUses,
      { keepsDaysOf, ...(checkDateOf ? { checkDateOf } : {}) },
      new Map(
        itemsOf(summarize(lines)).flatMap(({ ingredientId, purchase }) =>
          purchase ? [[ingredientId, unitCount(purchase)] as const] : [],
        ),
      ),
    );
    // En vare som er krysset av, blir stående der brukeren krysset den av.
    const isRest = (id: string) => checkedAtHome.get(id) ?? openPacks.get(id)?.coversAll === true;
    for (const [id, needed] of Object.entries(needs)) {
      const atHome = isRest(id);
      if (!atHome && !alreadyBought[id]?.some((purchase) => purchase.atHome)) continue;
      needs[id] = needed.map((need) => ({ ...need, atHome }));
    }
    const isAtHome = ({ ingredientId }: ShoppingContribution) =>
      pantry.has(ingredientId) || isRest(ingredientId);
    const list = summarize(
      lines.filter((line) => !isAtHome(line)),
      new Set(checkedAtHome.keys()),
      bought,
      openPacks,
    );
    const atHome = summarize(
      // Av en rest trengs bare mengden, ikke en hel pakke.
      lines
        .filter(isAtHome)
        .map((line) => (isRest(line.ingredientId) ? { ...line, need: undefined } : line)),
      new Set(checkedAtHome.keys()),
      bought,
      openPacks,
    );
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
        surplus: surplus.map((rest) => ({
          ...rest,
          name: metaById.get(rest.ingredientId)?.name ?? rest.ingredientId,
        })),
      },
    ];
  });
}

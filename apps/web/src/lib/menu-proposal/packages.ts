import {
  usePackages,
  type IsoDate,
  type PackagedStock,
  type PlannedDish,
  type QuantityMode,
} from "@etisk-mat/domain";
import type { PackagedItem } from "@etisk-mat/menu-engine";
import type { PlannedSides } from "@/lib/meal-calendar/sides";
import { recipeScale } from "@/lib/personal-portion";
import type { RecipeView } from "@/lib/recipe-data";
import { mealContributions } from "@/lib/shopping-list/contributions";
import {
  stockOf,
  trackedNeeds,
  useAfter,
  usesOf,
  type DatedUse,
  type PackageChoices,
  type PackagedNeed,
} from "@/lib/shopping-list/packaged";

/* Åpnede pakker i et menyforslag: hva hver middag bruker, og hva som er igjen til den neste. Bare varene vi vet hvor lenge
   holder seg. */

export interface MenuPackages extends PackageChoices {
  quantityMode: QuantityMode | undefined;
}

type Meal = Pick<PlannedDish, "recipeId" | "meal" | "sides" | "leftoversOf">;

/** Det et måltid bruker av varene vi følger, målt i pakker. Samme mengder som på handlelista. */
export function packagesOf(
  recipe: RecipeView,
  meal: Meal,
  servings: number,
  sides: Pick<PlannedSides, "sidesOf" | "portionOf">,
  targetKcal: number | null,
  { quantityMode, ...choices }: MenuPackages,
): Map<string, PackagedNeed> {
  const scale = recipeScale(
    { ...recipe, ...(targetKcal ? sides.portionOf(meal) : undefined) },
    servings,
    targetKcal,
  );
  const extra = sides.sidesOf(meal);
  return trackedNeeds(
    mealContributions(extra ? [recipe, extra.view] : [recipe], scale, quantityMode),
    choices,
  );
}

/** Varene slik motoren trenger dem. Det som er åpnet før perioden og fortsatt holder, er med. */
export function packagedItems(
  before: readonly DatedUse[],
  all: Iterable<ReadonlyMap<string, PackagedNeed>>,
  { keepsDaysOf }: Pick<PackageChoices, "keepsDaysOf">,
): Map<string, PackagedItem> {
  const items = new Map<string, PackagedItem>();
  for (const needs of all)
    for (const [id, need] of needs) {
      const keepsDays = keepsDaysOf(id);
      if (items.has(id) || need.nok === undefined || keepsDays === undefined) continue;
      const stock: PackagedStock = stockOf(need, keepsDays);
      const { open } = usePackages(usesOf(id, before), stock);
      items.set(id, {
        ...stock,
        nok: need.nok,
        ...(open && open.until >= 0 ? { atHome: open.amount, atHomeSince: open.since } : {}),
      });
    }
  return items;
}

/**
 * Varene `meal` bruker av en pakke som ble åpnet til et tidligere måltid, og dagen det var. Bare når det sparer en ny pakke:
 * en slant som går med sammen med en ny boks, er ikke noe å si fra om.
 */
export function usesLeftover(
  meal: DatedUse,
  earlier: readonly DatedUse[],
  { keepsDaysOf }: Pick<PackageChoices, "keepsDaysOf">,
): { ingredientId: string; openedOn: IsoDate }[] {
  const dates = new Map(earlier.map(({ day, date }) => [day, date]));
  return [...meal.needs].flatMap(([ingredientId, need]) => {
    const stock = stockOf(need, keepsDaysOf(ingredientId) ?? 0);
    const { rest, buy } = useAfter(ingredientId, [meal], earlier, stock);
    const openedOn = rest && dates.get(rest.since);
    return openedOn && buy < useAfter(ingredientId, [meal], [], stock).buy
      ? [{ ingredientId, openedOn }]
      : [];
  });
}

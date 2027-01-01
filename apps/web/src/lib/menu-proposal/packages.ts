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
import { packagedNeeds, stockOf, type PackagedNeed } from "@/lib/shopping-list/packaged";

/* Åpnede pakker i et menyforslag: hva hver middag bruker, og hva som er igjen til den neste. Bare varene vi vet hvor lenge
   holder seg. */

export interface PackageChoices {
  /** Dager resten av varen kan brukes. Utelatt når det er ukjent. */
  keepsDaysOf: (ingredientId: string) => number | undefined;
  quantityMode: QuantityMode | undefined;
  /** Varene brukeren har sagt at de har hjemme. Dem må ingen kjøpe. */
  pantry: ReadonlySet<string>;
}

type Meal = Pick<PlannedDish, "recipeId" | "meal" | "sides" | "leftoversOf">;

/** Det et måltid bruker av varene vi følger, målt i pakker. Samme mengder som på handlelista. */
export function packagesOf(
  recipe: RecipeView,
  meal: Meal,
  servings: number,
  sides: Pick<PlannedSides, "sidesOf" | "portionOf">,
  targetKcal: number | null,
  { keepsDaysOf, quantityMode, pantry }: PackageChoices,
): Map<string, PackagedNeed> {
  const scale = recipeScale(
    { ...recipe, ...(targetKcal ? sides.portionOf(meal) : undefined) },
    servings,
    targetKcal,
  );
  const extra = sides.sidesOf(meal);
  const needs = packagedNeeds(
    mealContributions(extra ? [recipe, extra.view] : [recipe], scale, quantityMode),
  );
  return new Map([...needs].filter(([id]) => keepsDaysOf(id) !== undefined && !pantry.has(id)));
}

/** Et måltid som er laget eller bestemt, og det det bruker. */
export interface DatedUse {
  date: IsoDate;
  day: number;
  needs: ReadonlyMap<string, PackagedNeed>;
}

const usesOf = (id: string, meals: readonly DatedUse[]) =>
  meals.flatMap(({ day, needs }) => {
    const need = needs.get(id);
    return need ? [{ day, amount: need.amount }] : [];
  });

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
    const { open } = usePackages(usesOf(ingredientId, earlier), stock);
    const openedOn = open ? dates.get(open.since) : undefined;
    if (!open || !openedOn) return [];
    const toBuy = (rest: Partial<PackagedStock>) =>
      usePackages([{ day: meal.day, amount: need.amount }], { ...stock, ...rest }).buy;
    const saves = toBuy({ atHome: open.amount, atHomeSince: open.since }) < toBuy({});
    return saves ? [{ ingredientId, openedOn }] : [];
  });
}

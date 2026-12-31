// Hva en endring i kalenderen gjør med handlelista. Ren logikk, uten oppslag.

import { z } from "zod";
import {
  addDays,
  DishMoves,
  Id,
  Portions,
  Uuid,
  type IsoDate,
  type PlannedDish,
} from "@etisk-mat/domain";
import { formatDay } from "@/lib/meal-calendar/dates";
import { upperFirst } from "@/lib/text";
import { shoppingAmount, type ShoppingItem } from "./aggregate";
import { itemsOf, type CalendarTrip } from "./trips";

/** En endring brukeren er i ferd med å gjøre i kalenderen. */
export const CalendarChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("remove"), id: Uuid }),
  z.object({ kind: z.literal("replace"), id: Uuid, toRecipeId: Id }),
  z.object({ kind: z.literal("portions"), id: Uuid, servings: Portions.shape.servings }),
  z.object({ kind: z.literal("move"), moves: DishMoves }),
]);
export type CalendarChange = z.infer<typeof CalendarChange>;

export const changedIds = (change: CalendarChange): string[] =>
  change.kind === "move" ? change.moves.map(({ id }) => id) : [change.id];

/** Rettene slik de blir etter endringen. */
export function applyChange(dishes: readonly PlannedDish[], change: CalendarChange): PlannedDish[] {
  if (change.kind === "remove") return dishes.filter(({ id }) => id !== change.id);
  return dishes.map((dish) => {
    if (change.kind === "move") {
      const move = change.moves.find(({ id }) => id === dish.id);
      return move ? { ...dish, date: move.to } : dish;
    }
    if (dish.id !== change.id) return dish;
    return change.kind === "replace"
      ? { ...dish, recipeId: change.toRecipeId }
      : { ...dish, portions: { ...dish.portions, servings: change.servings } };
  });
}

/** En vare som kommer på lista eller går ut av den. */
export interface ItemChange {
  name: string;
  amount: string | null;
  bought: boolean;
}

export interface TripChanges {
  from: IsoDate;
  title: string;
  added: ItemChange[];
  removed: ItemChange[];
  changed: { name: string; before: string; after: string }[];
}

/** «Lørdag 2. januar», «Før lørdag 2. januar», eller «De neste sju dagene» uten handledager. */
export function tripTitle(
  { from, to, shoppingDay }: Pick<CalendarTrip, "from" | "to" | "shoppingDay">,
  hasWeekdays: boolean,
): string {
  if (shoppingDay) return upperFirst(formatDay(from));
  return hasWeekdays ? `Før ${formatDay(addDays(to, 1))}` : "De neste sju dagene";
}

const amountOf = (item: ShoppingItem) => shoppingAmount(item) ?? "etter behov";
const toChange = (item: ShoppingItem): ItemChange => ({
  name: item.name,
  amount: shoppingAmount(item),
  bought: item.checked,
});

/** Forskjellen brukeren ville sett på lista. Det som avrundes bort der, er ingen forskjell. */
export function shoppingChanges(
  before: readonly CalendarTrip[],
  after: readonly CalendarTrip[],
  hasWeekdays: boolean,
): TripChanges[] {
  const trips = new Map([...before, ...after].map((trip) => [trip.from, trip]));
  return [...trips.values()]
    .sort((a, b) => a.from.localeCompare(b.from))
    .flatMap((trip): TripChanges[] => {
      const [old, next] = [before, after].map((side) => {
        const same = side.find(({ from }) => from === trip.from);
        return new Map((same ? itemsOf(same.list) : []).map((item) => [item.ingredientId, item]));
      }) as [Map<string, ShoppingItem>, Map<string, ShoppingItem>];
      const only = (items: typeof old, others: typeof old) =>
        [...items.values()].filter(({ ingredientId }) => !others.has(ingredientId)).map(toChange);
      const added = only(next, old);
      const removed = only(old, next);
      const changed = [...next.values()].flatMap((item) => {
        const was = old.get(item.ingredientId);
        if (!was || amountOf(was) === amountOf(item)) return [];
        return [{ name: item.name, before: amountOf(was), after: amountOf(item) }];
      });
      if (added.length + removed.length + changed.length === 0) return [];
      return [{ from: trip.from, title: tripTitle(trip, hasWeekdays), added, removed, changed }];
    });
}

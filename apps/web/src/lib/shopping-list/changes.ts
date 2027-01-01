// Hva en endring i kalenderen gjør med handlelista. Ren logikk, uten oppslag.

import { z } from "zod";
import {
  addDays,
  ChosenSides,
  DishMoves,
  Id,
  Portions,
  Uuid,
  type IsoDate,
  type PlannedDish,
} from "@etisk-mat/domain";
import { formatDay } from "@/lib/meal-calendar/dates";
import { upperFirst } from "@/lib/text";
import {
  boughtAmount,
  shoppingAmount,
  type ShoppingItem,
  type ShoppingListView,
} from "./aggregate";
import { itemsOf, type CalendarTrip } from "./trips";

/** En endring brukeren er i ferd med å gjøre i kalenderen. */
export const CalendarChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("remove"), id: Uuid }),
  z.object({ kind: z.literal("replace"), id: Uuid, toRecipeId: Id }),
  z.object({ kind: z.literal("portions"), id: Uuid, servings: Portions.shape.servings }),
  z.object({ kind: z.literal("sides"), id: Uuid, sides: ChosenSides }),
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
    if (change.kind === "replace") return { ...dish, recipeId: change.toRecipeId, sides: null };
    if (change.kind === "sides") return { ...dish, sides: change.sides };
    return { ...dish, portions: { ...dish.portions, servings: change.servings } };
  });
}

/** Forskjellen på én av listene, som tekst for hver vare. */
export interface ListChanges {
  added: string[];
  removed: string[];
  changed: string[];
}

export interface TripChanges {
  from: IsoDate;
  title: string;
  toBuy: ListChanges;
  /** Varene brukeren har sagt at de har hjemme. */
  atHome: ListChanges;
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
const boughtOf = (item: ShoppingItem) => {
  const amount = item.checked ? "" : boughtAmount(item);
  return amount === null ? null : `${amount} handlet`.trim();
};

/** «Ris 150 g (handlet)» */
function describe(item: ShoppingItem): string {
  const bought = boughtOf(item);
  return [item.name, shoppingAmount(item), bought && `(${bought})`].filter(Boolean).join(" ");
}

/** «Løk fra 350 g til 200 g (handlet)». Null når varen står likt på lista. */
function describeChange(before: ShoppingItem, after: ShoppingItem): string | null {
  const bought = boughtOf(after);
  if (amountOf(before) !== amountOf(after)) {
    const change = `${after.name} fra ${amountOf(before)} til ${amountOf(after)}`;
    return bought ? `${change} (${bought})` : change;
  }
  if (boughtOf(before) === bought) return null;
  const nothing = "ikke handlet";
  return `${after.name} ${amountOf(after)}: ${boughtOf(before) ?? nothing} før, ${bought ?? nothing} nå`;
}

function listChanges(before?: ShoppingListView, after?: ShoppingListView): ListChanges {
  const [old, next] = [before, after].map(
    (list) => new Map((list ? itemsOf(list) : []).map((item) => [item.ingredientId, item])),
  ) as [Map<string, ShoppingItem>, Map<string, ShoppingItem>];
  const only = (items: typeof old, others: typeof old) =>
    [...items.values()].filter(({ ingredientId }) => !others.has(ingredientId)).map(describe);
  return {
    added: only(next, old),
    removed: only(old, next),
    changed: [...next.values()].flatMap((item) => {
      const was = old.get(item.ingredientId);
      return (was && describeChange(was, item)) ?? [];
    }),
  };
}

export const hasChanges = ({ added, removed, changed }: ListChanges): boolean =>
  added.length + removed.length + changed.length > 0;

/** Forskjellen brukeren ville sett på lista. Det som avrundes bort der, er ingen forskjell. */
export function shoppingChanges(
  before: readonly CalendarTrip[],
  after: readonly CalendarTrip[],
  hasWeekdays: boolean,
): TripChanges[] {
  const trips = new Map([...before, ...after].map((trip) => [trip.from, trip]));
  return [...trips.values()]
    .sort((a, b) => a.from.localeCompare(b.from))
    .map(({ from, to, shoppingDay }) => {
      const [old, next] = [before, after].map((side) => side.find((trip) => trip.from === from));
      return {
        from,
        title: tripTitle({ from, to, shoppingDay }, hasWeekdays),
        toBuy: listChanges(old?.list, next?.list),
        atHome: listChanges(old?.atHome, next?.atHome),
      };
    })
    .filter(({ toBuy, atHome }) => hasChanges(toBuy) || hasChanges(atHome));
}

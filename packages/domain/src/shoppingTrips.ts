import { z } from "zod";
import { Id, Uuid, type IsoDate } from "./common";
import { addDays, datesFrom } from "./mealCalendar";

/**
 * Handlelista som følger av måltidskalenderen. Lista regnes ut fra rettene hver gang og lagres ikke. Det som lagres, er
 * hvilke ukedager brukeren handler, og hva som er krysset av.
 */

/** Ukedagene brukeren handler. Mandag er 1 og søndag 7. */
export const ShoppingWeekdays = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));
export type ShoppingWeekdays = z.infer<typeof ShoppingWeekdays>;

export const isoWeekday = (date: IsoDate): number => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** Så langt frem handles det når brukeren ikke har faste handledager, og så lenge til neste gang det er samme ukedag. */
const WEEK = 7;

/** Rettene fra og med `from` til og med `to` handles inn samlet. */
export interface ShoppingTrip {
  from: IsoDate;
  to: IsoDate;
  /** `from` er en av brukerens handledager. Ellers er det dagene før neste handledag, eller uka uten handledager. */
  shoppingDay: boolean;
}

/**
 * Handleturene den neste uka. Maten til en dag handles på den siste handledagen før måltidet, eller samme dag. Dagene
 * frem til første handledag er en egen tur, så det som mangler nå, ikke gjemmer seg på lista til lørdag.
 */
export function shoppingTrips(today: IsoDate, weekdays: readonly number[]): ShoppingTrip[] {
  const days = datesFrom(today, WEEK).filter((date) => weekdays.includes(isoWeekday(date)));
  const [first] = days;
  if (!first) return [{ from: today, to: addDays(today, WEEK - 1), shoppingDay: false }];
  const next = [...days.slice(1), addDays(first, WEEK)];
  return [
    ...(first > today ? [{ from: today, to: addDays(first, -1), shoppingDay: false }] : []),
    ...days.map((from, i) => ({ from, to: addDays(next[i]!, -1), shoppingDay: true })),
  ];
}

/** Så mange dager frem i kalenderen handleturene kan dekke. */
export const SHOPPING_HORIZON_DAYS = 2 * WEEK - 1;

/** Det én planlagt rett trenger av én vare. Null gram betyr at oppskriften ikke oppgir noen mengde. */
export const ShoppingNeed = z.object({
  dishId: Uuid,
  ingredientId: Id.max(200),
  grams: z.number().nonnegative().max(1_000_000).nullable(),
  /** Om et kryss betyr at brukeren har varen igjen hjemme, og ikke har kjøpt den. Utelatt når det ikke er avgjort av lista. */
  atHome: z.boolean().optional(),
});
export type ShoppingNeed = z.infer<typeof ShoppingNeed>;

/**
 * Et kryss på lista lagres per rett, med mengden brukeren så. Da følger det retten når den flyttes, forsvinner med den,
 * og resten av lista beholder kryssene sine.
 */
export type ShoppingPurchase = ShoppingNeed;

/** Forskjeller som forsvinner i avrundingen på lista, skal ikke gi et nytt innkjøp. */
const isNegligible = (missing: number, needed: number) => missing <= needed * 0.02 + 0.5;

/** Hvor mye av behovet som er krysset av. `covered` når det ikke er mer å handle. */
export function purchased(
  needs: readonly ShoppingNeed[],
  purchases: readonly ShoppingPurchase[],
): { covered: boolean; grams: number } {
  let grams = 0;
  let covered = needs.length > 0;
  for (const need of needs) {
    const purchase = purchases.find(
      ({ dishId, ingredientId }) => dishId === need.dishId && ingredientId === need.ingredientId,
    );
    const bought = Math.min(purchase?.grams ?? 0, need.grams ?? 0);
    grams += bought;
    if (!purchase || (need.grams !== null && !isNegligible(need.grams - bought, need.grams))) {
      covered = false;
    }
  }
  return { covered, grams };
}

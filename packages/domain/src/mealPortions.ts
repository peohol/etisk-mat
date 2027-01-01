import type { z } from "zod";
import { Uuid, type IsoDate } from "./common";
import {
  addDays,
  datesFrom,
  Portions,
  SeenDish,
  type LeftoverMeal,
  type PlannedDish,
} from "./mealCalendar";

/**
 * Porsjoner og rester i måltidskalenderen. Rester er det som er laget, minus det som er spist samme dag, minus det som
 * er brukt senere. De er alltid av samme matlaging, så de gir aldri ny råvare eller matlaging.
 */

/**
 * Regelen for rester (docs/product/holdbarhet-og-oppbevaring.md, vedtatt 27.12.2026 etter Mattilsynets 2–4 dager):
 * til og med dag 2 planlegges de som vanlig, dag 3–4 må maten sjekkes først, og senere foreslås de ikke.
 */
const FINE_DAYS = 2;
const MAX_DAYS = 4;

export type LeftoverTiming = "before" | "fine" | "check" | "late";

/** Hvordan en dag passer for rester av en rett som lages `cookedOn`. */
export function leftoverTiming(cookedOn: IsoDate, date: IsoDate): LeftoverTiming {
  if (date <= cookedOn) return "before";
  if (date <= addDays(cookedOn, FINE_DAYS)) return "fine";
  return date <= addDays(cookedOn, MAX_DAYS) ? "check" : "late";
}

/** Dagene restene kan legges på. */
export const leftoverDays = (cookedOn: IsoDate): IsoDate[] =>
  datesFrom(addDays(cookedOn, 1), MAX_DAYS);

/** Dagen retten er laget, eller skal lages. */
export const cookingDay = ({
  date,
  cooked,
}: {
  date: IsoDate;
  cooked: { on: IsoDate } | null;
}): IsoDate => cooked?.on ?? date;

/** Dagen retten restene kommer fra, er laget eller skal lages. For andre retter dagen de er planlagt. */
export const leftoverSourceDay = ({
  leftoversOf,
  date,
}: Pick<PlannedDish, "leftoversOf" | "date">): IsoDate =>
  leftoversOf ? cookingDay(leftoversOf) : date;

/** Rester kan bare flyttes til dagene de holder seg. Andre retter kan flyttes fritt. */
export const holdsUntil = (
  dish: Pick<PlannedDish, "leftoversOf" | "date">,
  date: IsoDate,
): boolean => !dish.leftoversOf || leftoverDays(leftoverSourceDay(dish)).includes(date);

/**
 * Porsjonene slik brukeren så dem. `cookedId` sier om det var planen eller en laget rett, så en endring aldri lagres på
 * feil sted.
 */
export const SeenPortions = SeenDish.extend({
  cookedId: Uuid.nullable(),
  ...Portions.shape,
});
export type SeenPortions = z.infer<typeof SeenPortions>;

export const seenPortions = (dish: PlannedDish): SeenPortions => ({
  id: dish.id,
  recipeId: dish.recipeId,
  date: dish.date,
  cookedId: dish.cooked?.id ?? null,
  ...dish.portions,
});

const placed = (leftovers: readonly LeftoverMeal[]): number =>
  leftovers.reduce((sum, { servings }) => sum + servings, 0);

/** Porsjonene som blir til overs etter første måltid og ikke er brukt. Null når det er ukjent. */
export const leftoverServings = (
  { servings, eating }: Pick<Portions, "servings" | "eating">,
  used = 0,
): number | null =>
  servings === null || eating === null ? null : Math.max(0, servings - eating - used);

/** Restene som ikke er lagt på noen dag. 0 når antallet er ukjent: da påstår vi ikke at det finnes rester. */
export const unplacedLeftovers = (portions: Portions, used = 0): number =>
  Math.max(0, (leftoverServings(portions, used) ?? 0) - placed(portions.leftovers));

/** Restene som fortsatt kan brukes i dag, og som ikke er lagt på noen dag. */
export const usableLeftovers = (
  { cooked, portions }: Pick<PlannedDish, "cooked" | "portions">,
  today: IsoDate,
): number =>
  cooked && ["fine", "check"].includes(leftoverTiming(cooked.on, today))
    ? unplacedLeftovers(portions, cooked.used)
    : 0;

/** Går tallene opp? Det spises aldri mer enn det lages. */
export const portionsAddUp = (portions: Portions, used = 0): boolean => {
  const { servings, eating, leftovers } = portions;
  if (servings === null || eating === null) return leftovers.length === 0 && used === 0;
  return eating + used + placed(leftovers) <= servings;
};

/** Er det færre rester enn det som er lagt på dager, tas det bort fra den siste dagen først. */
export function fitLeftovers(
  leftovers: readonly LeftoverMeal[],
  available: number,
): LeftoverMeal[] {
  let left = available;
  return leftovers.flatMap(({ date, servings }) => {
    const kept = Math.min(servings, left);
    left -= kept;
    return kept > 0 ? [{ date, servings: kept }] : [];
  });
}

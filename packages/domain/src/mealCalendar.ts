import { z } from "zod";
import { Id, IsoDate, Uuid } from "./common";
import { recipeCategoryIds } from "./recipeCategory";

/**
 * Måltidskalenderen (docs/plans/maltidsplanlegging-teknisk.md). Det som er planlagt og det som er laget, er to
 * forskjellige ting: planen kan endres fritt, mens en laget rett står til registreringen angres.
 */

export const MealId = z.enum(recipeCategoryIds("meals"));
export type MealId = z.infer<typeof MealId>;

/** Måltidet en rett planlegges til når brukeren ikke har valgt noe annet. */
export const DEFAULT_MEAL: MealId = "middag";

export const PlannedDish = z.object({
  id: Uuid,
  date: IsoDate,
  meal: MealId,
  recipeId: Id,
  /** Registreringen av at retten er laget, og dagen det skjedde. Null når den bare er planlagt. */
  cooked: z.object({ id: Uuid, on: IsoDate }).nullable(),
});
export type PlannedDish = z.infer<typeof PlannedDish>;

const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (date: IsoDate, days: number): IsoDate =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const datesFrom = (first: IsoDate, count: number): IsoDate[] =>
  Array.from({ length: count }, (_, day) => addDays(first, day));

/** Så langt frem går det an å planlegge. */
export const MAX_DAYS_AHEAD = 365;

/** Kan en rett legges på denne dagen? Dager som har vært, er historikk og ikke noe man planlegger. */
export const canPlanOn = (date: IsoDate, today: IsoDate): boolean =>
  date >= today && date <= addDays(today, MAX_DAYS_AHEAD);

/** Så langt tilbake går det an å registrere en rett som laget. Rommer den som registrerer i etterkant. */
const MAX_DAYS_BACK = 31;

/** Kan en rett registreres som laget denne dagen? Aldri frem i tid. */
export const canHaveCookedOn = (date: IsoDate, today: IsoDate): boolean =>
  date <= today && date >= addDays(today, -MAX_DAYS_BACK);

/**
 * Dagen en rett regnes som laget når brukeren merker den i kalenderen: dagen den var planlagt, eller i dag hvis den
 * lages tidligere enn planlagt.
 */
export const assumedCookingDate = (planned: IsoDate, today: IsoDate): IsoDate =>
  planned < today ? planned : today;

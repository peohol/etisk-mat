import { addDays, type MealId } from "./mealCalendar";
import type { IsoDate } from "./common";

/*
 * Oppsummeringen av det brukeren har laget og spist. Den regnes ut hver gang og lagres ikke. Matlagingen teller den
 * dagen retten lages, og måltidet den dagen maten spises. Det som bare er planlagt, teller aldri.
 */

/** Så lang er én periode. */
export const HISTORY_DAYS = 30;

/** Færre måltider enn dette sier for lite til å vises, og for lite til å sammenlignes med. */
export const MIN_HISTORY_MEALS = 10;

/** Én matlaging, med tallene fra den dagen. Null er ukjent, aldri 0. */
export interface CookedMeal {
  on: IsoDate;
  meal: MealId;
  recipeId: string;
  /** Porsjonene som ble laget. Det oppskriften gir, når brukeren ikke har valgt noe annet. */
  made: number | null;
  /** Spist samme dag. Ukjent regnes som et måltid, for det er det vanlige. */
  eaten: number | null;
  /** Tiden brukeren noterte. */
  minutes: number | null;
  priceNokPerServing: number | null;
  climateKgPerServing: number | null;
}

/** Rester som er spist eller kastet. */
export interface UsedLeftovers {
  on: IsoDate;
  meal: MealId;
  kind: "eaten" | "discarded";
  servings: number;
}

export interface MealHistory {
  cooked: readonly CookedMeal[];
  leftovers: readonly UsedLeftovers[];
}

/** Et gjennomsnitt, og hvor mange av matlagingene det bygger på. */
export interface HistoryAverage {
  /** Null når under halvparten av matlagingene har tallet. */
  value: number | null;
  known: number;
}

export interface HistorySummary {
  /** Måltider som er spist, også av rester. To retter til samme middag er ett måltid. */
  meals: number;
  /** Ganger brukeren har laget mat, og hvor mange forskjellige retter det ble. */
  cooked: number;
  dishes: number;
  /** Per porsjon som ble laget. */
  priceNok: HistoryAverage;
  climateKg: HistoryAverage;
  /** Per matlaging. */
  minutes: HistoryAverage;
  /** Porsjoner brukeren har registrert som kastet. */
  discarded: number;
}

function average(
  cooked: readonly CookedMeal[],
  valueOf: (meal: CookedMeal) => number | null,
  weightOf: (meal: CookedMeal) => number | null,
): HistoryAverage {
  let sum = 0;
  let weights = 0;
  let known = 0;
  for (const meal of cooked) {
    const value = valueOf(meal);
    const weight = weightOf(meal);
    if (value === null || weight === null) continue;
    sum += value * weight;
    weights += weight;
    known += 1;
  }
  return { value: known > 0 && known * 2 >= cooked.length ? sum / weights : null, known };
}

const servingsOf = ({ made }: CookedMeal) => made;

export function summarizeHistory(
  { cooked, leftovers }: MealHistory,
  from: IsoDate,
  to: IsoDate,
): HistorySummary {
  const inPeriod = ({ on }: { on: IsoDate }) => on >= from && on <= to;
  const made = cooked.filter(inPeriod);
  const used = leftovers.filter(inPeriod);
  const eaten = [
    ...made.filter((meal) => meal.eaten !== 0),
    ...used.filter(({ kind }) => kind === "eaten"),
  ];
  return {
    meals: new Set(eaten.map(({ on, meal }) => `${on} ${meal}`)).size,
    cooked: made.length,
    dishes: new Set(made.map(({ recipeId }) => recipeId)).size,
    priceNok: average(made, (meal) => meal.priceNokPerServing, servingsOf),
    climateKg: average(made, (meal) => meal.climateKgPerServing, servingsOf),
    minutes: average(
      made,
      (meal) => meal.minutes,
      () => 1,
    ),
    discarded: used
      .filter(({ kind }) => kind === "discarded")
      .reduce((sum, { servings }) => sum + servings, 0),
  };
}

/** Den første dagen sammenligningen trenger. */
export const historyStart = (today: IsoDate): IsoDate => addDays(today, 1 - 2 * HISTORY_DAYS);

export interface RecentHistory {
  current: HistorySummary;
  previous: HistorySummary | null;
}

/**
 * De siste 30 dagene, til og med i dag, og de 30 før. Null når det er registrert for lite. Uten nok i den forrige
 * perioden er det ingenting å sammenligne med.
 */
export function recentHistory(history: MealHistory, today: IsoDate): RecentHistory | null {
  const first = addDays(today, 1 - HISTORY_DAYS);
  const current = summarizeHistory(history, first, today);
  if (current.meals < MIN_HISTORY_MEALS) return null;
  const previous = summarizeHistory(history, historyStart(today), addDays(first, -1));
  return { current, previous: previous.meals < MIN_HISTORY_MEALS ? null : previous };
}

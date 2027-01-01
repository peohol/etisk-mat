import type { Budget, Menu, MenuProblem, Quota } from "./problem";

/** Kravene i en ferdig meny. Brukes i søket og for å kontrollere svaret. */

export const countedIn = ({ slots, dishes }: Quota, menu: Menu): number =>
  slots.reduce((count, slot) => count + (dishes.has(menu[slot]!) ? 1 : 0), 0);

/** Så mange plasser som mangler, eller er for mye. */
export function missedBy(quota: Quota, menu: Menu): number {
  const count = countedIn(quota, menu);
  return Math.max((quota.min ?? 0) - count, count - (quota.max ?? Infinity), 0);
}

export const isHard = ({ cost }: Quota | Budget): boolean => cost === undefined;

/** Avrunding i kroner skal ikke gjøre en meny på grensen ulovlig. */
export const PRICE_SLACK = 1e-6;

/** Hvor langt over beløpet menyen er, som andel av det. 0 når den er innenfor. */
export function overBudget(
  { max, perServing, slots: covered }: Budget,
  { slots }: MenuProblem,
  menu: Menu,
): number {
  const sum = covered.reduce(
    (total, slot) => total + perServing[menu[slot]!]! * slots[slot]!.servings,
    0,
  );
  return sum <= max + PRICE_SLACK ? 0 : sum / max - 1;
}

/** Har plassene som skal ha hver sin rett, det? */
export const allDifferent = ({ noRepeats }: MenuProblem, menu: Menu): boolean =>
  noRepeats.every((slots) => new Set(slots.map((slot) => menu[slot])).size === slots.length);

export const meetsPeriodRules = (problem: MenuProblem, menu: Menu): boolean =>
  allDifferent(problem, menu) &&
  problem.quotas.every((quota) => !isHard(quota) || missedBy(quota, menu) === 0) &&
  (problem.budgets ?? []).every(
    (budget) => !isHard(budget) || overBudget(budget, problem, menu) === 0,
  );

export const isAllowed = (problem: MenuProblem, menu: Menu): boolean =>
  menu.length === problem.slots.length &&
  menu.every((dish, slot) => problem.slots[slot]!.candidates.includes(dish)) &&
  meetsPeriodRules(problem, menu);

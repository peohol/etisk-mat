import type { Dish, MenuProblem, PackagedItem, Weights } from "./problem";
import { isAllowed } from "./rules";
import { costOf } from "./cost";

/* Oppdiktede oppgaver til testene, med faste tall for hver `seed`. Retter, skårer, priser og vekter er ikke ekte. */

export const TEST_WEIGHTS: Weights = {
  merits: { health: 0.25, environment: 0.25, welfare: 0.25, ethics: 0.25, price: 0.4 },
  traits: { mainIngredient: 0.8, dishType: 0.4, cuisine: 0.3 },
  repeat: 1,
  wastePerNok: 0.5 / 30,
};

export const dish = (id: string, rest: Partial<Dish> = {}): Dish => ({
  id,
  merits: {},
  traits: {},
  ...rest,
});

export const problemOf = (
  dishes: readonly Dish[],
  days: number,
  rest: Partial<MenuProblem> = {},
): MenuProblem => ({
  dishes,
  slots: Array.from({ length: days }, (_, day) => ({
    day,
    servings: 1,
    candidates: dishes.map((_, index) => index),
  })),
  quotas: [],
  noRepeats: true,
  weights: TEST_WEIGHTS,
  ...rest,
});

function numbers(seed: number) {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >>> 8) / 0x7fffff;
  };
  return { next, below: (count: number) => Math.min(Math.floor(next() * count), count - 1) };
}

/** En realistisk oppgave: tidsgrense per dag, minst tre av sju uten kjøtt, pakker som deles, og en del historikk. */
export function randomProblem(seed: number, days: number, count: number): MenuProblem {
  const { next, below } = numbers(seed * 7919 + 17);
  const itemCount = Math.max(18, Math.round(count * 0.6));
  const items = new Map<string, PackagedItem>(
    Array.from({ length: itemCount }, (_, index) => [
      `vare-${index}`,
      { perPackage: [100, 150, 200, 250, 300, 400, 500][below(7)]!, nok: 15 + below(35) },
    ]),
  );
  const minutes: number[] = [];
  const vegetarian = new Set<number>();
  const dishes = Array.from({ length: count }, (_, index): Dish => {
    minutes.push(10 + 5 * below(9));
    if (next() < 0.5) vegetarian.add(index);
    const used = new Set<number>();
    for (let wanted = 2 + below(3); used.size < wanted;) used.add(below(itemCount));
    return dish(`rett-${index}`, {
      merits: {
        health: next(),
        environment: next(),
        welfare: next(),
        ethics: next(),
        price: next(),
      },
      traits: {
        mainIngredient: [`r${below(14)}`],
        dishType: [`t${below(10)}`],
        cuisine: [`k${below(8)}`],
      },
      uses: [...used].map((item) => ({ item: `vare-${item}`, perServing: 20 + 10 * below(9) })),
    });
  });
  return problemOf(dishes, days, {
    slots: Array.from({ length: days }, (_, day) => ({
      day,
      servings: 2 + below(4),
      candidates: dishes.flatMap((_, index) =>
        minutes[index]! <= (day % 7 < 5 ? 30 : 60) ? [index] : [],
      ),
    })),
    quotas: [
      {
        dishes: vegetarian,
        slots: Array.from({ length: days }, (_, day) => day),
        min: Math.floor((days * 3) / 7),
      },
    ],
    items,
    past: dishes.flatMap(({ id, traits }) =>
      next() < 0.25 ? [{ daysBefore: 1 + below(28), dishId: id, traits }] : [],
    ),
  });
}

/** Fasiten på små oppgaver: alle menyer prøves. `undefined` når ingen er lovlig. */
export function bestByTryingAll(problem: MenuProblem): { cost: number; allowed: number } {
  let cost = Infinity;
  let allowed = 0;
  const menu: number[] = [];
  const visit = (slot: number) => {
    if (slot === problem.slots.length) {
      if (!isAllowed(problem, menu)) return;
      allowed++;
      cost = Math.min(cost, costOf(problem, menu));
      return;
    }
    for (const candidate of problem.slots[slot]!.candidates) {
      if (problem.noRepeats && menu.includes(candidate)) continue;
      menu.push(candidate);
      visit(slot + 1);
      menu.pop();
    }
  };
  visit(0);
  return { cost, allowed };
}

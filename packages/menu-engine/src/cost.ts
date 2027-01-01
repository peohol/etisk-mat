import { UNKNOWN_MERIT, repeatAfter, similarityAfter } from "./assumptions";
import {
  MERITS,
  TRAITS,
  type Dish,
  type Menu,
  type MenuProblem,
  type Merit,
  type Trait,
  type Traits,
  type Weights,
} from "./problem";
import { isHard, missedBy, overBudget } from "./rules";

/**
 * Hvor langt en meny er fra det vi helst vil ha. Lavere er bedre, og summen kan deles opp ledd for ledd, så forslaget kan
 * forklares.
 */
export type CostTerm = Merit | Trait | "repeat" | "waste" | "wishes";
export type CostTerms = Record<CostTerm, number>;

const shares = (a: readonly string[] | undefined, b: readonly string[] | undefined): boolean =>
  a !== undefined && b !== undefined && a.some((value) => b.includes(value));

/** Trekket for at to middager med dette antallet dager mellom seg ligner. */
function addLikeness(
  terms: CostTerms,
  { traits, repeat }: Weights,
  a: { id: string; traits: Traits },
  b: { id: string; traits: Traits },
  days: number,
): void {
  const similarity = similarityAfter(Math.max(days - 1, 0));
  for (const trait of TRAITS)
    if (shares(a.traits[trait], b.traits[trait])) terms[trait] += traits[trait] * similarity;
  if (a.id === b.id) terms.repeat += repeat * repeatAfter(days);
}

export interface Purchase {
  need: number;
  buy: number;
  /** Det som er igjen når perioden er over, også det som ikke holdt seg. */
  left: number;
}

/** Hva som må kjøpes av hver pakkevare når varene brukes i rekkefølge. */
export function purchases(
  { dishes, slots, items }: MenuProblem,
  menu: Menu,
): Map<string, Purchase> {
  const needs = new Map<string, { day: number; amount: number }[]>();
  menu.forEach((dish, slot) => {
    const { day, servings } = slots[slot]!;
    for (const { item, perServing } of dishes[dish]!.uses ?? []) {
      if (!items?.has(item)) continue;
      const list = needs.get(item) ?? [];
      list.push({ day, amount: perServing * servings });
      needs.set(item, list);
    }
  });
  return new Map(
    [...needs].map(([id, uses]) => {
      const { perPackage, atHome = 0, keepsDays = Infinity } = items!.get(id)!;
      uses.sort((a, b) => a.day - b.day);
      const purchase = { need: 0, buy: 0, left: 0 };
      let open = atHome;
      let openedOn = uses[0]!.day;
      for (const { day, amount } of uses) {
        if (day - openedOn > keepsDays) {
          purchase.left += open;
          open = 0;
        }
        if (open < amount) {
          const bought = Math.ceil((amount - open) / perPackage - 1e-9) * perPackage;
          purchase.buy += bought;
          open += bought;
          openedOn = day;
        }
        open -= amount;
        purchase.need += amount;
      }
      purchase.left += open;
      return [id, purchase];
    }),
  );
}

/** Verdien av det som blir til overs. */
export function wasteNok(problem: MenuProblem, menu: Menu): number {
  let waste = 0;
  for (const [id, { left }] of purchases(problem, menu)) {
    const { perPackage, nok } = problem.items!.get(id)!;
    waste += (left / perPackage) * nok;
  }
  return waste;
}

/** Det ønskene som ikke er oppfylt, koster til sammen. */
function wishCost(problem: MenuProblem, menu: Menu): number {
  let cost = 0;
  for (const quota of problem.quotas)
    if (!isHard(quota)) cost += quota.cost! * missedBy(quota, menu);
  for (const budget of problem.budgets ?? []) {
    const over = isHard(budget) ? 0 : overBudget(budget, problem, menu);
    if (over > 0) cost += budget.cost! * (1 + over);
  }
  return cost;
}

const noCost = (): CostTerms =>
  Object.fromEntries(
    [...MERITS, ...TRAITS, "repeat", "waste", "wishes"].map((term) => [term, 0]),
  ) as CostTerms;

export function costTerms(problem: MenuProblem, menu: Menu): CostTerms {
  const { dishes, slots, weights, past = [] } = problem;
  const terms = noCost();
  menu.forEach((index, slot) => {
    const dish: Dish = dishes[index]!;
    const { day } = slots[slot]!;
    for (const merit of MERITS)
      terms[merit] += weights.merits[merit] * (1 - (dish.merits[merit] ?? UNKNOWN_MERIT));
    for (let other = 0; other < slot; other++)
      addLikeness(terms, weights, dish, dishes[menu[other]!]!, Math.abs(day - slots[other]!.day));
    for (const { daysBefore, dishId, traits } of past)
      addLikeness(terms, weights, dish, { id: dishId, traits }, day + daysBefore);
  });
  terms.waste = weights.wastePerNok * wasteNok(problem, menu);
  terms.wishes = wishCost(problem, menu);
  return terms;
}

export const costOf = (problem: MenuProblem, menu: Menu): number =>
  Object.values(costTerms(problem, menu)).reduce((sum, term) => sum + term, 0);

/**
 * Det samme som `costOf`, men raskt nok til å kalles hundretusenvis av ganger: alt som bare avhenger av én rett på én plass,
 * eller av to retter, regnes ut én gang.
 */
export function costFunction(problem: MenuProblem): (menu: Menu) => number {
  const { dishes, slots, weights, items } = problem;
  const alone = { ...problem, quotas: [], budgets: [], items: new Map() };
  const single = slots.map((slot) =>
    dishes.map((_, index) => costOf({ ...alone, slots: [slot] }, [index])),
  );
  const similarity: number[][] = dishes.map((a) =>
    dishes.map((b) =>
      TRAITS.reduce(
        (sum, trait) =>
          sum + (shares(a.traits[trait], b.traits[trait]) ? weights.traits[trait] : 0),
        0,
      ),
    ),
  );
  const between = slots.map((a) =>
    slots.map((b) => {
      const days = Math.abs(a.day - b.day);
      return {
        similarity: similarityAfter(Math.max(days - 1, 0)),
        repeat: weights.repeat * repeatAfter(days),
      };
    }),
  );
  const countsWaste = items !== undefined && items.size > 0 && weights.wastePerNok > 0;
  return (menu) => {
    let cost = 0;
    for (let slot = 0; slot < menu.length; slot++) {
      const index = menu[slot]!;
      cost += single[slot]![index]!;
      for (let other = 0; other < slot; other++) {
        const apart = between[slot]![other]!;
        cost += similarity[index]![menu[other]!]! * apart.similarity;
        if (index === menu[other]) cost += apart.repeat;
      }
    }
    if (countsWaste) cost += weights.wastePerNok * wasteNok(problem, menu);
    return cost + wishCost(problem, menu);
  };
}

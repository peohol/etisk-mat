import type { Menu, MenuProblem } from "./problem";
import { isHard, PRICE_SLACK } from "./rules";

/**
 * Går kravene opp i det hele tatt? Et eget, fullstendig søk som ikke ser på hva som er best. «Umulig» er bare et svar når
 * alt er prøvd. Finner vi ikke ut av det innen `maxSteps`, sier vi det.
 */
export type Feasibility =
  { status: "mulig"; menu: Menu } | { status: "umulig" } | { status: "ikke_avgjort" };

const MAX_STEPS = 200_000;

/** Kan hver plass få sin egen rett? Finner en kobling, så «sju dager, seks retter» avgjøres uten å prøve alt. */
function enoughDifferentDishes({ slots, dishes }: MenuProblem, group: readonly number[]): boolean {
  const slotOf = new Array<number>(dishes.length).fill(-1);
  const place = (slot: number, seen: Set<number>): boolean =>
    slots[slot]!.candidates.some((dish) => {
      if (seen.has(dish)) return false;
      seen.add(dish);
      if (slotOf[dish]! >= 0 && !place(slotOf[dish]!, seen)) return false;
      slotOf[dish] = slot;
      return true;
    });
  return group.every((slot) => place(slot, new Set()));
}

export function findAllowedMenu(problem: MenuProblem, maxSteps = MAX_STEPS): Feasibility {
  const { slots, dishes, noRepeats } = problem;
  const quotas = problem.quotas.filter(isHard);
  const budgets = (problem.budgets ?? []).filter(isHard);
  if (slots.some(({ candidates }) => candidates.length === 0)) return { status: "umulig" };
  if (!noRepeats.every((group) => enoughDifferentDishes(problem, group)))
    return { status: "umulig" };

  const groupsOf = slots.map((_, slot) =>
    noRepeats.flatMap((group, index) => (group.includes(slot) ? [index] : [])),
  );
  // To plasser som er like for alle kravene, kan bytte rett. Da holder det å prøve rettene i én rekkefølge.
  const slotKind = slots.map(({ candidates, servings }, slot) =>
    [
      candidates.join(),
      groupsOf[slot]!.join(),
      ...[...quotas, ...budgets].map(({ slots: of }) => (of.includes(slot) ? "1" : "0")),
      budgets.length > 0 ? servings : "",
    ].join("|"),
  );
  const firstOfKind = slotKind.map((kind) => slotKind.indexOf(kind));
  // Plassene med færrest valg først, så en blindvei oppdages tidlig. Like plasser må stå samlet.
  const order = slots
    .map((_, slot) => slot)
    .sort(
      (a, b) =>
        slots[a]!.candidates.length - slots[b]!.candidates.length ||
        firstOfKind[a]! - firstOfKind[b]! ||
        a - b,
    );
  const quotaSlots = quotas.map(({ slots: of }) => new Set(of));
  const pricesOf = budgets.map(({ perServing, slots: of }) => {
    const covered = new Set(of);
    return (dish: number, slot: number) =>
      covered.has(slot) ? perServing[dish]! * slots[slot]!.servings : 0;
  });

  // Det plassene fra og med nummer `at` i rekkefølgen kan bidra med.
  const canStillCount = quotas.map(({ dishes: members }, quota) =>
    suffixSums(order, (slot) =>
      quotaSlots[quota]!.has(slot) && slots[slot]!.candidates.some((dish) => members.has(dish))
        ? 1
        : 0,
    ),
  );
  const mustStillCount = quotas.map(({ dishes: members }, quota) =>
    suffixSums(order, (slot) =>
      quotaSlots[quota]!.has(slot) && slots[slot]!.candidates.every((dish) => members.has(dish))
        ? 1
        : 0,
    ),
  );
  // Der hver plass skal ha sin egen rett, kan et slag ikke telle oftere enn det finnes ubrukte retter av det.
  const oncePerDish = quotas.map(({ dishes: members, slots: of }, quota) => ({
    groups: noRepeats.flatMap((group, index) =>
      of.every((slot) => group.includes(slot)) ? [index] : [],
    ),
    dishes: [...members].filter((dish) =>
      slots.some(
        ({ candidates }, slot) => quotaSlots[quota]!.has(slot) && candidates.includes(dish),
      ),
    ),
  }));
  const leastPrice = pricesOf.map((priceOf) =>
    suffixSums(order, (slot) =>
      Math.min(...slots[slot]!.candidates.map((dish) => priceOf(dish, slot))),
    ),
  );

  // To retter som er like for alle kravene, er like gode her. Da holder det å prøve den ene.
  const openFor = dishes.map((_, dish) =>
    slots.map(({ candidates }) => (candidates.includes(dish) ? "1" : "0")).join(""),
  );
  const kind = dishes.map((_, dish) =>
    [
      openFor[dish],
      quotas.map(({ dishes: members }) => (members.has(dish) ? "1" : "0")).join(""),
      budgets.map(({ perServing }) => perServing[dish]).join(),
    ].join("|"),
  );

  // De billigste rettene først når det er et beløp.
  const [firstPrice] = pricesOf;
  const ranked = slots.map(({ candidates }, slot) =>
    firstPrice
      ? [...candidates].sort((a, b) => firstPrice(a, slot) - firstPrice(b, slot))
      : candidates,
  );
  const menu = new Array<number>(slots.length);
  /** Rettene som alt står i hver gruppe med plasser som skal ha hver sin rett. */
  const usedIn = noRepeats.map(() => new Set<number>());
  const counts = quotas.map(() => 0);
  const unused = (quota: number): number => {
    const { groups, dishes: members } = oncePerDish[quota]!;
    return Math.min(
      Infinity,
      ...groups.map((group) => members.filter((dish) => !usedIn[group]!.has(dish)).length),
    );
  };
  let steps = 0;
  const TOO_LONG = Symbol();

  function place(at: number, spent: readonly number[]): boolean {
    if (at === order.length) return true;
    if (++steps > maxSteps) throw TOO_LONG;
    const slot = order[at]!;
    const tried = new Set<string>();
    const before = order[at - 1];
    const from =
      before !== undefined && slotKind[before] === slotKind[slot]
        ? ranked[slot]!.indexOf(menu[before]!)
        : 0;
    for (const dish of ranked[slot]!.slice(from)) {
      if (groupsOf[slot]!.some((group) => usedIn[group]!.has(dish))) continue;
      const alike = `${kind[dish]}|${usedIn.map((used) => (used.has(dish) ? "1" : "0")).join("")}`;
      if (tried.has(alike)) continue;
      tried.add(alike);
      const prices = pricesOf.map((priceOf, budget) => spent[budget]! + priceOf(dish, slot));
      const affordable = prices.every(
        (price, budget) =>
          price + leastPrice[budget]![at + 1]! <= budgets[budget]!.max + PRICE_SLACK,
      );
      if (!affordable) continue;
      const adds = quotas.map(({ dishes: members }, quota) =>
        quotaSlots[quota]!.has(slot) && members.has(dish) ? 1 : 0,
      );
      menu[slot] = dish;
      groupsOf[slot]!.forEach((group) => usedIn[group]!.add(dish));
      const fits = quotas.every(({ min = 0, max = Infinity }, quota) => {
        const count = counts[quota]! + adds[quota]!;
        return (
          count + mustStillCount[quota]![at + 1]! <= max &&
          count + Math.min(canStillCount[quota]![at + 1]!, unused(quota)) >= min
        );
      });
      if (fits) {
        adds.forEach((add, quota) => (counts[quota]! += add));
        if (place(at + 1, prices)) return true;
        adds.forEach((add, quota) => (counts[quota]! -= add));
      }
      groupsOf[slot]!.forEach((group) => usedIn[group]!.delete(dish));
    }
    return false;
  }

  try {
    return place(
      0,
      budgets.map(() => 0),
    )
      ? { status: "mulig", menu }
      : { status: "umulig" };
  } catch (error) {
    if (error === TOO_LONG) return { status: "ikke_avgjort" };
    throw error;
  }
}

/** Summen fra og med hver plass i rekkefølgen, med 0 til slutt. */
function suffixSums(order: readonly number[], amount: (slot: number) => number): number[] {
  const sums = new Array<number>(order.length + 1).fill(0);
  for (let at = order.length - 1; at >= 0; at--) sums[at] = sums[at + 1]! + amount(order[at]!);
  return sums;
}

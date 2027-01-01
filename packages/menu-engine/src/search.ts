import { costFunction } from "./cost";
import type { Menu, MenuProblem } from "./problem";
import { meetsPeriodRules } from "./rules";

/**
 * Leter etter den beste menyen: bytter retter så lenge det hjelper, og begynner på nytt fra mange steder. Samme oppgave gir
 * alltid samme svar. Svaret er det beste vi fant, ikke bevist best.
 */

/** Nye startpunkter: 120 for en uke. Hver runde tar lengre tid når perioden er lang, så da blir det færre. */
const roundsFor = (slots: number): number => Math.max(40, Math.min(120, Math.round(840 / slots)));
const SEED = 7;
/** Mindre forskjeller enn dette er regnefeil. */
const EPSILON = 1e-9;

/** Tall fra 0 til 1 som ser tilfeldige ut, men er de samme hver gang (mulberry32). */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

interface Found {
  menu: number[];
  cost: number;
}

/** Bytter én rett, eller to plasser, så lenge noe blir bedre. */
function improve(
  problem: MenuProblem,
  costOf: (menu: Menu) => number,
  start: readonly number[],
): Found {
  const { slots } = problem;
  const open = slots.map(({ candidates }) => new Set(candidates));
  const menu = [...start];
  let cost = costOf(menu);
  /** Beholder endringen som alt er gjort i `menu`, når den er bedre og lovlig. */
  const keeps = (): boolean => {
    const next = costOf(menu);
    if (next >= cost - EPSILON || !meetsPeriodRules(problem, menu)) return false;
    cost = next;
    return true;
  };
  for (let improved = true; improved;) {
    improved = false;
    for (let slot = 0; slot < slots.length; slot++) {
      let kept = menu[slot]!;
      for (const dish of slots[slot]!.candidates) {
        if (dish === kept) continue;
        menu[slot] = dish;
        if (keeps()) {
          kept = dish;
          improved = true;
        }
      }
      menu[slot] = kept;
      for (let other = 0; other < slot; other++) {
        const [mine, theirs] = [menu[slot]!, menu[other]!];
        if (mine === theirs || !open[slot]!.has(theirs) || !open[other]!.has(mine)) continue;
        menu[slot] = theirs;
        menu[other] = mine;
        if (keeps()) improved = true;
        else {
          menu[slot] = mine;
          menu[other] = theirs;
        }
      }
    }
  }
  return { menu, cost };
}

/** Bytter to til fire tilfeldige plasser. `undefined` når det ikke ble en lovlig meny. */
function shake(
  problem: MenuProblem,
  from: readonly number[],
  random: () => number,
): number[] | undefined {
  const { slots } = problem;
  const pick = (count: number) => Math.floor(random() * count);
  for (let attempt = 0; attempt < 100; attempt++) {
    const menu = [...from];
    for (let change = 2 + pick(3); change > 0; change--) {
      const slot = pick(slots.length);
      const { candidates } = slots[slot]!;
      menu[slot] = candidates[pick(candidates.length)]!;
    }
    if (meetsPeriodRules(problem, menu)) return menu;
  }
  return undefined;
}

/** `start` er en lovlig meny, normalt fra `findAllowedMenu`. */
export function findBestMenu(
  problem: MenuProblem,
  start: Menu,
  rounds = roundsFor(problem.slots.length),
): Menu {
  const costOf = costFunction(problem);
  const random = seededRandom(SEED);
  let current = improve(problem, costOf, start);
  let best = current;
  for (let round = 0; round < rounds; round++) {
    const shaken = shake(problem, current.menu, random);
    if (!shaken) continue;
    const next = improve(problem, costOf, shaken);
    // Litt dårligere godtas som utgangspunkt, så søket kommer seg videre.
    if (next.cost < current.cost + 0.02) current = next;
    if (next.cost < best.cost - EPSILON) best = next;
  }
  return best.menu;
}

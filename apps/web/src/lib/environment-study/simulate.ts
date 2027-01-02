import { ENVIRONMENT_SUBSCORE_WEIGHTS } from "@etisk-mat/scoring";
import type { StudyBasis, StudyDish, StudyLine, StudyUnit } from "./basis";
import {
  BASIS_LABELS,
  SUBSCORE_KEYS,
  againstReference,
  againstWorldDiet,
  amountsOf,
  anchorsOf,
  burdenIndex,
  burdensOf,
  environmentOf,
  logBetween,
  median,
  normalizer,
  percentile,
  today,
  type Basis,
  type EnvironmentResult,
  type Ingredients,
  type Subscore,
  type Transform,
} from "./model";
import type { References } from "./references";
import { WORLD_DIET } from "./world-diet";

/* Simuleringene i revisjonen av miljøskåringen (docs/scoring/miljorevisjon/plan.md). Ren logikk: tilfeldige menyer bruker
   et fast frø, så samme grunnlag alltid gir samme tall. */

export const TRANSFORMS = ["T0", "T1", "T2"] as const;
export type TransformKey = (typeof TRANSFORMS)[number];

const WATER = "ing-mvt-vann";
const STOCK = "ing-gronnsakskraft";
const OIL = "ing-mvt-rapsolje";
const SUGAR = "ing-mvt-sukker";
const POTATO = "ing-mvt-potet";
const MINCE = "ing-kjottdeig";
const BEANS = "ing-mvt-kidneybonner";
const CHEESE = "ing-mvt-gulost";

/** En måte å regne miljøskåren på. */
export interface Method {
  key: string;
  label: string;
  /** Det som skåres: måltidet når sammenligningsgrunnlaget er et måltid, ellers retten selv. */
  foodOf: (dish: StudyDish) => StudyDish;
  score: (food: StudyDish) => EnvironmentResult;
}

/** Alt simuleringene trenger, regnet ut én gang. */
export interface Study {
  basis: StudyBasis;
  ingredients: Ingredients;
  references: References;
  /** Rettene i databasen, og alle retter med referanserettene. */
  dishes: readonly StudyDish[];
  all: readonly StudyDish[];
  /** Måltidet en rett inngår i: med standardtilbehør når den har det, ellers retten selv. */
  mealOf: (dish: StudyDish) => StudyDish;
  method: (basis: Basis, transform?: TransformKey) => Method;
  /** Forslaget fra Kunnskap. */
  proposal: (options?: Parameters<typeof againstWorldDiet>[2]) => Method;
}

export function createStudy(
  basis: StudyBasis,
  referenceDishes: readonly StudyDish[],
  references: References,
): Study {
  const { ingredients } = basis;
  const { mains, wholeMeals } = anchorsOf(basis);
  const equivalentKg = normalizer(mains, wholeMeals, ingredients);
  const transforms: Record<TransformKey, Transform> = {
    T0: today,
    T1: logBetween(references.limits),
    T2: againstReference(references.perKg),
  };
  const meals = new Map(basis.meals.map((meal) => [meal.id, meal]));
  const mealOf = (dish: StudyDish) => meals.get(dish.id) ?? dish;
  const scoreWith =
    (kgOf: (amounts: ReturnType<typeof amountsOf>) => number, transform: TransformKey) =>
    (food: StudyDish) =>
      environmentOf(
        burdensOf(food, ingredients),
        kgOf(amountsOf(food, ingredients)),
        transforms[transform],
      );
  return {
    basis,
    ingredients,
    references,
    dishes: basis.dishes,
    all: [...basis.dishes, ...referenceDishes],
    mealOf,
    method: (key, transform = "T0") => ({
      key: `${key}-${transform}`,
      label: BASIS_LABELS[key],
      foodOf: key === "E" ? mealOf : (dish) => dish,
      score: scoreWith((amounts) => equivalentKg(key, amounts), transform),
    }),
    proposal: (options = {}) => ({
      key: "forslag",
      label: "Forslaget",
      foodOf: (dish) => dish,
      score: (food) => againstWorldDiet(food, ingredients, options),
    }),
  };
}

export const dishScore = (method: Method, dish: StudyDish): EnvironmentResult =>
  method.score(method.foodOf(dish));

const mean = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0) / values.length;

/** Plass for hver verdi (1 = høyest). Like verdier får snittet av plassene. */
export function ranksOf(values: readonly number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => b.value - a.value);
  const ranks = new Array<number>(values.length);
  for (let start = 0; start < order.length;) {
    let end = start;
    while (end + 1 < order.length && order[end + 1]!.value === order[start]!.value) end++;
    for (let i = start; i <= end; i++) ranks[order[i]!.index] = (start + end) / 2 + 1;
    start = end + 1;
  }
  return ranks;
}

/** Pearsons korrelasjon. Av plasser blir den Spearmans rangkorrelasjon. */
function pearson(a: readonly number[], b: readonly number[]): number {
  const [meanA, meanB] = [mean(a), mean(b)];
  const covariance = mean(a.map((value, i) => (value - meanA) * (b[i]! - meanB)));
  const deviation = (values: readonly number[], center: number) =>
    Math.sqrt(mean(values.map((value) => (value - center) ** 2)));
  return covariance / (deviation(a, meanA) * deviation(b, meanB));
}
export const rankCorrelation = (a: readonly number[], b: readonly number[]) =>
  pearson(ranksOf(a), ranksOf(b));

/* ---- Kravene ---- */

const withLine = (dish: StudyDish, ingredientId: string, grams: number): StudyDish => ({
  ...dish,
  lines: [...dish.lines, { ingredientId, grams }],
  cookedGrams: dish.cookedGrams === null ? null : dish.cookedGrams + grams,
});
const mapLines = (dish: StudyDish, change: (line: StudyLine) => StudyLine): StudyDish => ({
  ...dish,
  lines: dish.lines.map(change),
});
const totalGrams = (dish: StudyDish) =>
  dish.cookedGrams ?? dish.lines.reduce((total, { grams }) => total + grams, 0);

/** Endringer en kokk kan gjøre uten å endre hvor mye miljøet belastes av maten, eller med kjent virkning. */
export const CHANGES = {
  vann: {
    label: "1,25 dl mer vann per person",
    apply: (dish) => withLine(dish, WATER, 125 * dish.servings),
  },
  fordamping: {
    label: "20 % av den ferdige vekten fordamper",
    apply: (dish) => ({ ...dish, cookedGrams: totalGrams(dish) * 0.8 }),
  },
  dobbel: {
    label: "Dobbel oppskrift",
    apply: (dish) => ({
      ...mapLines(dish, (line) => ({ ...line, grams: line.grams * 2 })),
      cookedGrams: dish.cookedGrams === null ? null : dish.cookedGrams * 2,
      servings: dish.servings * 2,
    }),
  },
  porsjoner: {
    label: "Samme mat delt på dobbelt så mange",
    apply: (dish) => ({ ...dish, servings: dish.servings * 2 }),
  },
  kraft: {
    label: "1,25 dl grønnsakskraft i stedet for vann per person",
    apply: (dish) => ({
      ...withLine(dish, STOCK, 125 * dish.servings),
      cookedGrams: dish.cookedGrams,
    }),
  },
  olje: {
    label: "30 g mer rapsolje til fire",
    apply: (dish) => withLine(dish, OIL, 7.5 * dish.servings),
  },
  sukker: {
    label: "50 g mer sukker til fire",
    apply: (dish) => withLine(dish, SUGAR, 12.5 * dish.servings),
  },
  myeOlje: {
    label: "20 g rapsolje mer per person",
    apply: (dish) => withLine(dish, OIL, 20 * dish.servings),
  },
  myeSukker: {
    label: "50 g sukker mer per person",
    apply: (dish) => withLine(dish, SUGAR, 50 * dish.servings),
  },
  potet: {
    label: "200 g potet mer per person",
    apply: (dish) => withLine(dish, POTATO, 200 * dish.servings),
  },
  ost: {
    label: "25 g gulost mer per person",
    apply: (dish) => withLine(dish, CHEESE, 25 * dish.servings),
  },
  storfe: {
    label: "25 g storfekjøttdeig mer per person",
    apply: (dish) => withLine(dish, MINCE, 25 * dish.servings),
  },
} satisfies Record<string, { label: string; apply: (dish: StudyDish) => StudyDish }>;
export type Change = keyof typeof CHANGES;
export const CHANGE_KEYS = Object.keys(CHANGES) as Change[];

/** Hvor mange poeng skåren endrer seg for hver rett, ved en av endringene. */
export function changeEffects(
  study: Study,
  change: Change,
  method: Method,
  dishes: readonly StudyDish[] = study.all,
): { dish: StudyDish; points: number }[] {
  return dishes.map((dish) => {
    const food = method.foodOf(dish);
    const points = method.score(CHANGES[change].apply(food)).value - method.score(food).value;
    return { dish, points };
  });
}

/** Største utslag av 10 % mer av én enkelt vare i en rett. */
export function largestSmallChange(
  study: Study,
  method: Method,
): { dish: StudyDish; ingredientId: string; points: number } {
  let largest = { dish: study.dishes[0]!, ingredientId: "", points: 0 };
  for (const dish of study.all) {
    const food = method.foodOf(dish);
    const before = method.score(food).value;
    food.lines.forEach((line, index) => {
      const more: StudyDish = {
        ...food,
        lines: food.lines.map((other, i) =>
          i === index ? { ...other, grams: other.grams * 1.1 } : other,
        ),
        cookedGrams: food.cookedGrams === null ? null : food.cookedGrams + line.grams * 0.1,
      };
      const points = method.score(more).value - before;
      if (Math.abs(points) > Math.abs(largest.points))
        largest = { dish, ingredientId: line.ingredientId, points };
    });
  }
  return largest;
}

/** Bytter som skal gi bedre skår: storfekjøttdeig med bønner, og halvparten av osten i osteomeletten. */
export function swapEffects(study: Study, method: Method) {
  const gain = (dish: StudyDish, change: (line: StudyLine) => StudyLine) => {
    const food = method.foodOf(dish);
    return method.score(mapLines(food, change)).value - method.score(food).value;
  };
  const all = study.all;
  return {
    beefToBeans: all
      .filter(({ lines }) => lines.some(({ ingredientId }) => ingredientId === MINCE))
      .map((dish) => ({
        dish,
        points: gain(dish, (line) =>
          line.ingredientId === MINCE ? { ...line, ingredientId: BEANS } : line,
        ),
      })),
    halfCheese: all
      .filter(({ id }) => id === "recipe-osteomelett" || id === "ref-osteomelett")
      .map((dish) => ({
        dish,
        points: gain(dish, (line) =>
          line.ingredientId === CHEESE ? { ...line, grams: line.grams / 2 } : line,
        ),
      })),
  };
}

/** Rekkefølger som skal holde (beste først), og rettene som ikke skal komme dårligere ut enn brødskiver med ost. */
export const EXPECTED_ORDER: readonly (readonly [better: string, worse: string])[] = [
  ["ref-osteomelett", "recipe-osteomelett"],
  ["ref-bonnechili", "ref-bolognese"],
  ["ref-bolognese", "ref-biff"],
  ["ref-torskemiddag", "ref-biff"],
  ["ref-laksemiddag", "ref-biff"],
  ["ref-kyllingmiddag", "ref-biff"],
  ["ref-linsegryte", "ref-lapskaus"],
  ["ref-tofuwok", "ref-kyllingmiddag"],
  ["ref-gronn-salat", "ref-brodskive-ost"],
  ["ref-brokkoli", "ref-brodskive-ost"],
];

export function brokenOrders(study: Study, method: Method) {
  const byId = new Map(study.all.map((dish) => [dish.id, dish] as const));
  const value = (id: string) => dishScore(method, byId.get(id)!).value;
  return EXPECTED_ORDER.filter(([better, worse]) => value(better) <= value(worse)).map(
    ([better, worse]) => ({ better: byId.get(better)!, worse: byId.get(worse)! }),
  );
}

/** Så mye lavere belastning er tydelig lavere. */
const CLEARLY_LOWER = 0.7;

/** Par der den ene har tydelig lavere belastning både per kg og per kcal, og hvor mange av dem som får dårligst skår. */
export function overturnedPairs(study: Study, method: Method) {
  const rows = study.all.map((dish) => {
    const food = method.foodOf(dish);
    const amounts = amountsOf(food, study.ingredients);
    const index = burdenIndex(burdensOf(food, study.ingredients), study.references.perKg);
    return {
      perKg: index / amounts.rawKg,
      perMcal: index / amounts.megacalories,
      score: method.score(food).value,
    };
  });
  let pairs = 0;
  let overturned = 0;
  for (const low of rows)
    for (const high of rows) {
      if (low.perKg > CLEARLY_LOWER * high.perKg || low.perMcal > CLEARLY_LOWER * high.perMcal)
        continue;
      pairs++;
      if (low.score < high.score) overturned++;
    }
  return { pairs, overturned };
}

/* ---- Menyer over tid ---- */

const WEEKS = 2000;
const DAYS = 7;

/** Mulberry32. Fast frø, så menyene er de samme hver gang. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Hva som er likt hver kveld når retter settes sammen til uker. Lik energi gir metoder med energi i nevneren en fordel, og
 * lik vekt gir dem som deler på kilo en fordel, så de må ses samlet.
 */
export const SAME_EVERY_DAY = {
  energy: "Lik energi",
  asWritten: "Porsjonene som de står",
  both: "Halvt energi, halvt vekt",
  weight: "Lik vekt",
} as const;
export type SameEveryDay = keyof typeof SAME_EVERY_DAY;
const SAME_KEYS = Object.keys(SAME_EVERY_DAY) as SameEveryDay[];

interface Fit {
  /** Hvor godt snittet av skårene rangerer ukene (1 = lavest belastning øverst, hele veien). */
  rank: number;
  /** Så mye lavere belastning enn snittet har tidelen av ukene med best skår. */
  saving: number;
}
export interface MenuFit extends Record<SameEveryDay, Fit> {
  /** Ukene med lik energi som også ligger innen 10 % av medianen for protein og fiber. */
  equalNutrition: number;
}

/** Hvor godt snittet av skårene følger belastningen i tilfeldige uker. */
export function menuFit(study: Study, methods: readonly Method[]) {
  const pool = study.all.filter(({ mainDish }) => mainDish);
  const meals = pool.map((dish) => {
    const meal = study.mealOf(dish);
    const { megacalories, rawKg } = amountsOf(meal, study.ingredients);
    const content = (unit: string) =>
      meal.lines.reduce(
        (total, { ingredientId, grams }) =>
          total + (grams / 100) * (study.ingredients[ingredientId]!.per100g[unit] ?? 0),
        0,
      );
    /** Hvor mange kvelder oppskriften rekker til. Bare forholdet mellom rettene betyr noe, ikke enheten. */
    const evenings: Record<SameEveryDay, number> = {
      energy: megacalories,
      asWritten: meal.servings,
      both: (megacalories * 1000) / WORLD_DIET.kcal + (rawKg * 1000) / WORLD_DIET.grams,
      weight: rawKg,
    };
    const index = burdenIndex(burdensOf(meal, study.ingredients), study.references.perKg);
    return {
      loads: Object.fromEntries(SAME_KEYS.map((same) => [same, index / evenings[same]])) as Record<
        SameEveryDay,
        number
      >,
      protein: content("g_protein") / megacalories,
      fiber: content("g_fiber") / megacalories,
      scores: methods.map((method) => method.score(meal).value),
    };
  });
  const random = seeded(20270102);
  const weeks = Array.from({ length: WEEKS }, () => {
    const left = meals.map((_, index) => index);
    return Array.from(
      { length: DAYS },
      () => meals[left.splice(Math.floor(random() * left.length), 1)[0]!]!,
    );
  });
  type Meal = (typeof meals)[number];
  const total = (week: readonly Meal[], of: (meal: Meal) => number) =>
    week.reduce((sum, meal) => sum + of(meal), 0);
  const near = (of: (meal: Meal) => number) => {
    const middle = median(weeks.map((week) => total(week, of)));
    return (week: readonly Meal[]) => Math.abs(total(week, of) / middle - 1) <= 0.1;
  };
  const [nearProtein, nearFiber] = [near(({ protein }) => protein), near(({ fiber }) => fiber)];
  const similar = weeks.filter((week) => nearProtein(week) && nearFiber(week));
  const rank = (chosen: typeof weeks, method: number, same: SameEveryDay) =>
    rankCorrelation(
      chosen.map((week) => total(week, ({ scores }) => scores[method]!)),
      chosen.map((week) => -total(week, ({ loads }) => loads[same])),
    );
  const savingOf = (same: SameEveryDay, goodness: readonly number[]) => {
    const loads = weeks.map((week) => total(week, (meal) => meal.loads[same]));
    const places = ranksOf(goodness);
    return 1 - mean(loads.filter((_, i) => places[i]! <= WEEKS / 10)) / mean(loads);
  };
  const each = <T>(of: (same: SameEveryDay) => T) =>
    Object.fromEntries(SAME_KEYS.map((same) => [same, of(same)])) as Record<SameEveryDay, T>;
  return {
    bestSaving: each((same) =>
      savingOf(
        same,
        weeks.map((week) => -total(week, ({ loads }) => loads[same])),
      ),
    ),
    fits: methods.map((_, method): MenuFit => {
      const scores = weeks.map((week) => total(week, (meal) => meal.scores[method]!));
      return {
        ...each((same) => ({ rank: rank(weeks, method, same), saving: savingOf(same, scores) })),
        equalNutrition: rank(similar, method, "energy"),
      };
    }),
    similarWeeks: similar.length,
    dinners: pool.length,
  };
}

/* ---- Fordeling og følsomhet ---- */

/** Hvor stor del av vekten som mangler tall for et mål, av varene miljø er aktuelt for. */
export function missingShare(dish: StudyDish, ingredients: Ingredients, unit: StudyUnit): number {
  const counted = dish.lines.filter(
    ({ ingredientId }) => !ingredients[ingredientId]!.notApplicable,
  );
  const weight = (lines: readonly StudyLine[]) =>
    lines.reduce((total, { grams }) => total + grams, 0);
  return (
    weight(counted.filter(({ ingredientId }) => !ingredients[ingredientId]!.perKg[unit])) /
    weight(counted)
  );
}

export function distribution(values: readonly number[]) {
  return {
    p10: percentile(values, 10),
    p25: percentile(values, 25),
    p50: percentile(values, 50),
    p75: percentile(values, 75),
    p90: percentile(values, 90),
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

/** Andelen av rettene der en delskår ligger på gulvet eller i taket. */
export function atLimits(results: readonly EnvironmentResult[]) {
  return SUBSCORE_KEYS.map((key) => {
    const values = results.flatMap(({ subscores }) => subscores[key] ?? []);
    return {
      key,
      floor: values.filter((value) => value < 1).length / values.length,
      ceiling: values.filter((value) => value > 99).length / values.length,
      ...distribution(values),
    };
  });
}

/** Hvor stor del av forskjellene i miljøskår hver delskår står for. Summen er 1. */
export function indicatorInfluence(
  results: readonly EnvironmentResult[],
): Record<Subscore, number> {
  const contribution = (key: Subscore) =>
    results.map(({ subscores }) => {
      const weights = SUBSCORE_KEYS.reduce(
        (total, own) =>
          total + (subscores[own] === undefined ? 0 : ENVIRONMENT_SUBSCORE_WEIGHTS[own]),
        0,
      );
      return ((subscores[key] ?? 0) * ENVIRONMENT_SUBSCORE_WEIGHTS[key]) / weights;
    });
  const totals = results.map(({ value }) => value);
  const center = mean(totals);
  const variance = mean(totals.map((value) => (value - center) ** 2));
  return Object.fromEntries(
    SUBSCORE_KEYS.map((key) => {
      const own = contribution(key);
      const ownMean = mean(own);
      const covariance = mean(own.map((value, i) => (value - ownMean) * (totals[i]! - center)));
      return [key, covariance / variance];
    }),
  ) as Record<Subscore, number>;
}

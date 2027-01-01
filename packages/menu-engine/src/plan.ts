import {
  checkMenu,
  mainIngredientKind,
  weekdayOf,
  type IsoDate,
  type MenuCheck,
  type MenuEntry,
  type MenuRecipe,
  type MenuRequirement,
  type MenuStatus,
  type RecipeMenuFacts,
} from "@etisk-mat/domain";
import { costTerms, type CostTerms } from "./cost";
import { findAllowedMenu } from "./feasible";
import {
  type Budget,
  type Dish,
  type Menu,
  type MenuProblem,
  type PackagedAmountOf,
  type PackagedItem,
  type PackagedUse,
  type PastMeal,
  type Quota,
  type Traits,
  type Weights,
} from "./problem";
import { findBestMenu } from "./search";

/**
 * Fra det brukeren ber om til et menyforslag. Om en rett oppfyller et krav, avgjøres av `checkMenu`, så søket og kontrollen
 * aldri kan være uenige. Et krav endres eller droppes aldri her.
 */

/** En rett som kan foreslås. Kalleren har tatt bort det som ikke er en hel middag, ikke er synlig eller mangler mengder. */
export interface PlanRecipe {
  recipe: MenuRecipe;
  /** Hvor god retten er alene, fra 0 til 1. Utelatt når det er ukjent. */
  value?: number | undefined;
  facts?: Pick<RecipeMenuFacts, "mainIngredientIds" | "cuisine"> | undefined;
  uses?: readonly PackagedUse[];
  /** Står alt i planen, men kan ikke foreslås, for eksempel fordi den ikke er en hel middag. */
  onlyFixed?: true;
}

export interface PlanDay {
  date: IsoDate;
  servings: number;
  /** Måltidet som er bestemt fra før, og som ikke skal endres. */
  fixed?: Pick<MenuEntry, "recipeId" | "title">;
  /** Det det bestemte måltidet bruker av pakkevarer, når det er en annen mengde enn oppskriften sier. */
  uses?: readonly PackagedAmountOf[];
}

export interface PlanRequest {
  days: readonly PlanDay[];
  recipes: readonly PlanRecipe[];
  requirements: readonly MenuRequirement[];
  ingredientName: (ingredientId: string) => string | undefined;
  weights: Weights & {
    /** For hvert måltid et ønske ikke er oppfylt for. */
    wish: number;
  };
  items?: ReadonlyMap<string, PackagedItem>;
  past?: readonly PastMeal[];
}

/** En endring av ett krav som er prøvd, og som gjør at det går opp. */
export interface Relaxation {
  /** Plassen i `requirements`. */
  requirement: number;
  /** Kravet slik det må være. Utelatt når det må bort. */
  becomes?: MenuRequirement;
}

export type PlanResult =
  /**
   * Alle krav vi kan kontrollere, er sikkert oppfylt for dagene som ikke var bestemt. `check` er ikke «oppfylt» når noe som var
   * bestemt fra før bryter et krav, eller når et krav er fritekst. Det siste kan ingen meny oppfylle sikkert, så da får brukeren
   * forslaget med beskjed om hva som ikke er kontrollert.
   */
  | { status: "forslag"; entries: MenuEntry[]; check: MenuCheck; terms: CostTerms }
  /** Det finnes ingen meny vi er sikre på, men minst én der ingen krav er sikkert brutt. */
  | {
      status: "usikkert";
      qualified: number;
      /** Rettene som faller ut bare fordi en opplysning mangler eller er usikker. */
      mayQualify: string[];
      /** Kravene som er uavklart i en slik meny, som plass i `requirements`. Det kan for eksempel være prisanslaget. */
      unclear: number[];
      relaxations: Relaxation[];
    }
  | {
      status: "umulig";
      qualified: number;
      relaxations: Relaxation[];
      /** Beløpene måltidene som var bestemt fra før, sprenger alene, som plass i `requirements`. */
      spent: number[];
    }
  | { status: "ikke_avgjort" };

export const traitsOf = (
  categories: MenuRecipe["categories"],
  facts: PlanRecipe["facts"],
): Traits => ({
  ...(facts
    ? { mainIngredient: [...new Set(facts.mainIngredientIds.map(mainIngredientKind))] }
    : {}),
  ...(categories?.dishTypes.length ? { dishType: categories.dishTypes } : {}),
  ...(facts?.cuisine ? { cuisine: [facts.cuisine] } : {}),
});

const dishOf = ({ recipe, value, facts, uses }: PlanRecipe): Dish => ({
  id: recipe.id,
  ...(value === undefined ? {} : { value }),
  traits: traitsOf(recipe.categories, facts),
  ...(uses ? { uses } : {}),
});

/** Rettene i fast rekkefølge, så svaret ikke avhenger av rekkefølgen de kom i. */
const inFixedOrder = (recipes: readonly PlanRecipe[]) =>
  [...recipes].sort((a, b) => (a.recipe.id < b.recipe.id ? -1 : 1));

interface Model {
  problem: MenuProblem;
  /** Rettene som kan stå på minst én dag som ikke er bestemt. */
  qualified: ReadonlySet<number>;
  /** Kravene om pris det som er bestemt, alt har brukt mer enn. */
  spent: readonly number[];
}

/** Et krav som gjelder hvert måltid for seg, uten antall og ukedager. */
function asSingleMeal(requirement: MenuRequirement): MenuRequirement | undefined {
  const { weekdays: _, ...everyDay } = requirement;
  switch (everyDay.kind) {
    case "diet": {
      const { min: _min, ...one } = everyDay;
      return one;
    }
    case "category":
    case "main_ingredient": {
      const { min: _min, max: _max, ...one } = everyDay;
      return one;
    }
    case "use_ingredients":
    case "max_price":
    case "no_repeats":
    case "other":
      return undefined;
    default:
      return everyDay;
  }
}

/**
 * Et krav gjelder dagene som ikke er bestemt. Det som alt er bestemt, regnes med i antall, beløp og gjentakelse. Bryter det et
 * krav alene, skal resten bare ikke gjøre bruddet verre.
 */
function modelOf(
  { days, requirements, weights, items, past, ingredientName }: PlanRequest,
  recipes: readonly PlanRecipe[],
  /** Skal det som er usikkert, regnes som om det går bra? Da er det bare et sikkert brudd som stenger. */
  trustUnclear: boolean,
): Model {
  const dishes = recipes.map(dishOf);
  const byId = new Map(recipes.map(({ recipe }) => [recipe.id, recipe]));
  const positions = new Map(recipes.map(({ recipe }, index) => [recipe.id, index]));
  const firstDay = Date.parse(days[0]?.date ?? "1970-01-01");

  /** Plassen til det som alt er bestemt. Et måltid uten oppskrift blir en rett vi ikke vet noe om. */
  const fixed = days.map(({ fixed: meal }) => {
    if (!meal) return undefined;
    const known = meal.recipeId === undefined ? undefined : positions.get(meal.recipeId);
    if (known !== undefined) return known;
    if (meal.recipeId !== undefined) throw new Error(`Ukjent oppskrift: ${meal.recipeId}`);
    return dishes.push({ id: `tittel:${meal.title}`, traits: {} }) - 1;
  });

  const affectedBy = ({ weekdays }: MenuRequirement) =>
    days.flatMap(({ date }, slot) =>
      weekdays === undefined || weekdays.includes(weekdayOf(date)) ? [slot] : [],
    );
  /** Rettene som får ja, og de som kanskje ville fått det. Et måltid uten oppskrift er alltid kanskje. */
  const judge = (check: (recipe: MenuRecipe) => MenuStatus) => {
    const all = dishes.map((_, dish) =>
      dish < recipes.length ? check(recipes[dish]!.recipe) : "uavklart",
    );
    const having = (...wanted: MenuStatus[]) =>
      new Set(all.flatMap((status, dish) => (wanted.includes(status) ? [dish] : [])));
    return { sure: having("oppfylt"), possible: having("oppfylt", "uavklart") };
  };

  const open = days.map(() => recipes.map(({ onlyFixed }) => !onlyFixed));
  const close = (slot: number, allows: (dish: number) => boolean) =>
    recipes.forEach((_, dish) => (open[slot]![dish] &&= allows(dish)));
  const quotas: Quota[] = [];
  const budgets: Budget[] = [];
  const noRepeats: number[][] = [];
  const overspent: number[] = [];

  for (const [index, requirement] of requirements.entries()) {
    const slots = affectedBy(requirement);
    if (slots.length === 0) continue;
    const hard = requirement.level === "krav";
    const free = slots.filter((slot) => fixed[slot] === undefined);
    const decided = slots.flatMap((slot) => fixed[slot] ?? []);

    const addQuota = (
      members: ReadonlySet<number>,
      at: readonly number[],
      { min, max }: Pick<Quota, "min" | "max">,
    ) => {
      if (!hard) {
        quotas.push({
          dishes: members,
          slots: at,
          ...(min === undefined ? {} : { min }),
          ...(max === undefined ? {} : { max }),
          cost: weights.wish,
        });
        return;
      }
      const already = at.filter((slot) => members.has(fixed[slot] ?? -1)).length;
      quotas.push({
        dishes: members,
        slots: at.filter((slot) => fixed[slot] === undefined),
        ...(min === undefined ? {} : { min: Math.max(min - already, 0) }),
        ...(max === undefined ? {} : { max: Math.max(max - already, 0) }),
      });
    };

    const single = asSingleMeal(requirement);
    if (single) {
      const { sure, possible } = judge(
        ({ id }) =>
          checkMenu([{ recipeId: id }], [single], () => byId.get(id), ingredientName).results[0]!
            .status,
      );
      const passing = trustUnclear ? possible : sure;
      const { min, max } = { min: undefined, max: undefined, ...requirement };
      if (min !== undefined) addQuota(passing, slots, { min });
      // En rett som kanskje hører til, teller med når det ikke skal bli for mange.
      if (max !== undefined) addQuota(trustUnclear ? sure : possible, slots, { max });
      if (min === undefined && max === undefined) {
        if (hard) for (const slot of free) close(slot, (dish) => passing.has(dish));
        else addQuota(passing, slots, { min: slots.length });
      }
    } else if (requirement.kind === "use_ingredients") {
      const { by, ingredientIds } = requirement;
      const inTime = slots.filter((slot) => by === undefined || days[slot]!.date <= by);
      for (const id of ingredientIds) {
        const { sure, possible } = judge(({ ingredients }) =>
          ingredients.some((ingredient) => ingredient.id === id) ? "oppfylt" : "brutt",
        );
        addQuota(trustUnclear ? possible : sure, inTime, { min: 1 });
      }
    } else if (requirement.kind === "max_price") {
      const perServing = dishes.map((_, dish) => {
        const price = recipes[dish]?.recipe.price;
        return (trustUnclear ? price?.low : price?.high) ?? 0;
      });
      const spent = slots.reduce(
        (sum, slot) => sum + (perServing[fixed[slot] ?? -1] ?? 0) * days[slot]!.servings,
        0,
      );
      if (hard && spent > requirement.nok) overspent.push(index);
      budgets.push(
        hard
          ? { max: requirement.nok - spent, perServing, slots: free }
          : { max: requirement.nok, perServing, slots, cost: weights.wish },
      );
      // En rett uten full pris kan sprenge beløpet uten at vi ser det.
      if (hard && !trustUnclear)
        for (const slot of free)
          close(slot, (dish) => recipes[dish]!.recipe.price?.complete === true);
    } else if (requirement.kind === "no_repeats" && hard) {
      noRepeats.push(free);
      for (const slot of free) close(slot, (dish) => !decided.includes(dish));
    }
  }

  const choices = open.map((allowed) => allowed.flatMap((ok, dish) => (ok ? [dish] : [])));
  return {
    problem: {
      dishes,
      slots: days.map(({ date, servings, uses }, slot) => ({
        day: Math.round((Date.parse(date) - firstDay) / 86_400_000),
        servings,
        ...(uses ? { uses } : {}),
        candidates: fixed[slot] === undefined ? choices[slot]! : [fixed[slot]!],
      })),
      quotas,
      budgets,
      noRepeats,
      weights,
      ...(items ? { items } : {}),
      ...(past ? { past } : {}),
    },
    qualified: new Set(
      choices.flatMap((dishes, slot) => (fixed[slot] === undefined ? dishes : [])),
    ),
    spent: overspent,
  };
}

const entriesOf = (
  { days }: PlanRequest,
  recipes: readonly PlanRecipe[],
  menu: Menu,
): MenuEntry[] =>
  days.map(({ date, servings, fixed }, slot) => ({
    date,
    servings,
    meal: "middag",
    ...(fixed ?? { recipeId: recipes[menu[slot]!]!.recipe.id }),
  }));

const MINUTE_STEPS = [10, 15, 20, 30, 45, 60, 90, 120, 180];
const range = (from: number, to: number, step: number): number[] =>
  Array.from(
    { length: Math.max(Math.floor((to - from) / step) + 1, 0) },
    (_, i) => from + i * step,
  );

/** Mildere utgaver av et krav, den minste endringen først. `undefined` betyr at kravet må bort. */
function milder(requirement: MenuRequirement, days: number): (MenuRequirement | undefined)[] {
  switch (requirement.kind) {
    // En vare kan være unngått på grunn av allergi, så det foreslår vi aldri å gi slipp på.
    case "avoid_allergens":
    case "avoid_ingredients":
    case "avoid_ingredient_categories":
    case "other":
      return [];
    case "total_time":
    case "active_time":
      // Er tiden ukjent for mange retter, hjelper det ikke å øke grensen, bare å fjerne den.
      return [
        ...MINUTE_STEPS.filter((minutes) => minutes > requirement.maxMinutes).map((maxMinutes) => ({
          ...requirement,
          maxMinutes,
        })),
        undefined,
      ];
    case "min_score":
      return range(1, Math.floor(requirement.value / 10), 1).map((steps) => ({
        ...requirement,
        value: requirement.value - steps * 10,
      }));
    case "max_price":
      // Mangler for mange retter full pris, hjelper det ikke å øke beløpet, bare å fjerne det.
      return [
        ...[1.1, 1.25, 1.5, 2].map((factor) => ({
          ...requirement,
          nok: Math.ceil(requirement.nok * factor),
        })),
        undefined,
      ];
    case "diet":
      return [
        ...(requirement.diet === "vegansk"
          ? [{ ...requirement, diet: "vegetarisk" as const }]
          : []),
        ...range(1, (requirement.min ?? days) - 1, 1)
          .reverse()
          .map((min) => ({ ...requirement, min })),
        undefined,
      ];
    case "category":
    case "main_ingredient":
      if (requirement.min !== undefined && requirement.max === undefined)
        return [
          ...range(1, requirement.min - 1, 1)
            .reverse()
            .map((min) => ({ ...requirement, min })),
          undefined,
        ];
      if (requirement.max !== undefined && requirement.min === undefined)
        return range(requirement.max + 1, days, 1).map((max) => ({ ...requirement, max }));
      return [undefined];
    default:
      return [undefined];
  }
}

/** Endringene av ett krav om gangen som hjelper. Hver av dem er prøvd. */
function relaxationsFor(request: PlanRequest, recipes: readonly PlanRecipe[]): Relaxation[] {
  return request.requirements.flatMap((requirement, index): Relaxation[] => {
    if (requirement.level !== "krav") return [];
    for (const becomes of milder(requirement, request.days.length)) {
      const requirements = request.requirements.flatMap((other, at) =>
        at !== index ? [other] : becomes ? [becomes] : [],
      );
      const { problem } = modelOf({ ...request, requirements }, recipes, false);
      if (findAllowedMenu(problem).status === "mulig")
        return [{ requirement: index, ...(becomes ? { becomes } : {}) }];
    }
    return [];
  });
}

export function planMenu(request: PlanRequest): PlanResult {
  const recipes = inFixedOrder(request.recipes);
  const byId = new Map(recipes.map(({ recipe }) => [recipe.id, recipe]));
  const check = (entries: readonly MenuEntry[]) =>
    checkMenu(
      entries,
      request.requirements,
      ({ recipeId = "" }) => byId.get(recipeId),
      request.ingredientName,
    );

  const { problem, qualified } = modelOf(request, recipes, false);
  const found = findAllowedMenu(problem);
  if (found.status === "ikke_avgjort") return found;
  if (found.status === "mulig") {
    const menu = findBestMenu(problem, found.menu);
    const entries = entriesOf(request, recipes, menu);
    return { status: "forslag", entries, check: check(entries), terms: costTerms(problem, menu) };
  }

  const lenient = modelOf(request, recipes, true);
  const perhaps = findAllowedMenu(lenient.problem);
  if (perhaps.status === "ikke_avgjort") return perhaps;
  const relaxations = relaxationsFor(request, recipes);
  if (perhaps.status === "umulig")
    return {
      status: "umulig",
      qualified: qualified.size,
      relaxations,
      spent: [...lenient.spent],
    };
  const { results } = check(entriesOf(request, recipes, perhaps.menu));
  return {
    status: "usikkert",
    qualified: qualified.size,
    mayQualify: [...lenient.qualified]
      .filter((dish) => !qualified.has(dish))
      .map((dish) => recipes[dish]!.recipe.id),
    unclear: results.flatMap(({ requirement, status }, index) =>
      requirement.level === "krav" && status === "uavklart" ? [index] : [],
    ),
    relaxations,
  };
}

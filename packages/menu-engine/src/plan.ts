import {
  checkMenu,
  weekdayOf,
  type IsoDate,
  type MenuCheck,
  type MenuEntry,
  type MenuRecipe,
  type MenuRequirement,
  type MenuStatus,
  type RecipeMenuFacts,
} from "@etisk-mat/domain";
import { NOK_SCALE, NOK_STEP, SCORE_STEP, UNKNOWN_MERIT } from "./assumptions";
import { costTerms, type CostTerms } from "./cost";
import { findAllowedMenu } from "./feasible";
import {
  type Budget,
  type Dish,
  type Menu,
  type MenuProblem,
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
  | { status: "forslag"; entries: MenuEntry[]; check: MenuCheck; terms: CostTerms }
  /** Det går ikke med rettene vi er sikre på, men kanskje med noen der en opplysning mangler eller er usikker. */
  | { status: "usikkert"; qualified: number; mayQualify: string[]; relaxations: Relaxation[] }
  | { status: "umulig"; qualified: number; relaxations: Relaxation[] }
  | { status: "ikke_avgjort" };

const inSteps = (value: number, step: number) => Math.round(value / step) * step;

export function meritsOf({ scores, price }: Pick<MenuRecipe, "scores" | "price">): Dish["merits"] {
  const merits: Dish["merits"] = {};
  for (const dimension of ["health", "environment", "welfare", "ethics"] as const) {
    const score = scores[dimension];
    if (score && !score.preliminary) merits[dimension] = inSteps(score.value, SCORE_STEP) / 100;
  }
  if (price) {
    const known =
      1 - Math.min(inSteps((price.low + price.high) / 2, NOK_STEP), NOK_SCALE) / NOK_SCALE;
    // Mangler prisen på en vare, koster retten minst det vi vet. Den kan være dyr, men aldri billigere enn ukjent.
    merits.price = price.complete ? known : Math.min(known, UNKNOWN_MERIT);
  }
  return merits;
}

export const traitsOf = (
  categories: MenuRecipe["categories"],
  facts: PlanRecipe["facts"],
): Traits => ({
  ...(facts ? { mainIngredient: facts.mainIngredientIds } : {}),
  ...(categories?.dishTypes.length ? { dishType: categories.dishTypes } : {}),
  ...(facts?.cuisine ? { cuisine: [facts.cuisine] } : {}),
});

const dishOf = ({ recipe, facts, uses }: PlanRecipe): Dish => ({
  id: recipe.id,
  merits: meritsOf(recipe),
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
}

/** Et krav som gjelder hvert måltid for seg, uten antall og ukedager. */
function asSingleMeal(requirement: MenuRequirement): MenuRequirement | undefined {
  const { weekdays: _, ...everyDay } = requirement;
  switch (everyDay.kind) {
    case "diet": {
      const { min: _min, ...one } = everyDay;
      return one;
    }
    case "category": {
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

function modelOf(
  { days, requirements, weights, items, past, ingredientName }: PlanRequest,
  recipes: readonly PlanRecipe[],
  /** Skal retter vi er usikre på, regnes som om de oppfyller kravene? */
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
    return dishes.push({ id: `tittel:${meal.title}`, merits: {}, traits: {} }) - 1;
  });

  const affectedBy = ({ weekdays }: MenuRequirement) =>
    days.flatMap(({ date }, slot) =>
      weekdays === undefined || weekdays.includes(weekdayOf(date)) ? [slot] : [],
    );
  const verdicts = (requirement: MenuRequirement): MenuStatus[] =>
    recipes.map(
      ({ recipe }) =>
        checkMenu([{ recipeId: recipe.id }], [requirement], byId, ingredientName).results[0]!
          .status,
    );
  const withStatus = (all: readonly MenuStatus[], ...wanted: MenuStatus[]) =>
    new Set(all.flatMap((status, dish) => (wanted.includes(status) ? [dish] : [])));
  const passing = (all: readonly MenuStatus[]) =>
    trustUnclear ? withStatus(all, "oppfylt", "uavklart") : withStatus(all, "oppfylt");

  const open = days.map(() => recipes.map(({ onlyFixed }) => !onlyFixed));
  const quotas: Quota[] = [];
  const budgets: Budget[] = [];
  let noRepeats = false;

  for (const requirement of requirements) {
    const slots = affectedBy(requirement);
    const hard = requirement.level === "krav";
    const cost = hard ? {} : { cost: weights.wish };
    const single = asSingleMeal(requirement);
    if (single) {
      const all = verdicts(single);
      const { min, max } = { min: undefined, max: undefined, ...requirement };
      if (min !== undefined) quotas.push({ dishes: passing(all), slots, min, ...cost });
      // En rett som kanskje hører til, teller med når det ikke skal bli for mange.
      if (max !== undefined)
        quotas.push({ dishes: withStatus(all, "oppfylt", "uavklart"), slots, max, ...cost });
      if (min === undefined && max === undefined) {
        const allowed = passing(all);
        if (hard)
          for (const slot of slots)
            recipes.forEach((_, dish) => (open[slot]![dish] &&= allowed.has(dish)));
        else quotas.push({ dishes: allowed, slots, min: slots.length, ...cost });
      }
    } else if (requirement.kind === "use_ingredients") {
      const { by, ingredientIds } = requirement;
      const inTime = slots.filter((slot) => by === undefined || days[slot]!.date <= by);
      for (const id of ingredientIds)
        quotas.push({
          dishes: new Set(
            recipes.flatMap(({ recipe }, dish) =>
              recipe.ingredients.some((ingredient) => ingredient.id === id) ? [dish] : [],
            ),
          ),
          slots: inTime,
          min: 1,
          ...cost,
        });
    } else if (requirement.kind === "max_price") {
      const covered = slots.filter(
        (slot) => fixed[slot] === undefined || fixed[slot]! < recipes.length,
      );
      budgets.push({
        max: requirement.nok,
        perServing: recipes.map(({ recipe }) => recipe.price?.high ?? 0),
        slots: covered,
        ...cost,
      });
      // En rett uten full pris kan sprenge beløpet uten at vi ser det.
      if (hard && !trustUnclear)
        for (const slot of slots)
          recipes.forEach(
            ({ recipe }, dish) => (open[slot]![dish] &&= recipe.price?.complete === true),
          );
    } else if (requirement.kind === "no_repeats" && hard) {
      noRepeats = true;
    }
  }

  const choices = open.map((allowed) => allowed.flatMap((ok, dish) => (ok ? [dish] : [])));
  return {
    problem: {
      dishes,
      slots: days.map(({ date, servings }, slot) => ({
        day: Math.round((Date.parse(date) - firstDay) / 86_400_000),
        servings,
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
    // Allergi er ikke et ønske, så det foreslår vi aldri å gi slipp på.
    case "avoid_allergens":
    case "other":
      return [];
    case "total_time":
    case "active_time":
      return MINUTE_STEPS.filter((minutes) => minutes > requirement.maxMinutes).map(
        (maxMinutes) => ({ ...requirement, maxMinutes }),
      );
    case "min_score":
      return range(1, Math.floor(requirement.value / 10), 1).map((steps) => ({
        ...requirement,
        value: requirement.value - steps * 10,
      }));
    case "max_price":
      return [1.1, 1.25, 1.5, 2].map((factor) => ({
        ...requirement,
        nok: Math.ceil(requirement.nok * factor),
      }));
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
  const { problem, qualified } = modelOf(request, recipes, false);
  const found = findAllowedMenu(problem);
  if (found.status === "ikke_avgjort") return found;
  if (found.status === "mulig") {
    const menu = findBestMenu(problem, found.menu);
    const entries = entriesOf(request, recipes, menu);
    const byId = new Map(recipes.map(({ recipe }) => [recipe.id, recipe]));
    return {
      status: "forslag",
      entries,
      check: checkMenu(entries, request.requirements, byId, request.ingredientName),
      terms: costTerms(problem, menu),
    };
  }
  const relaxations = relaxationsFor(request, recipes);
  const lenient = modelOf(request, recipes, true);
  return findAllowedMenu(lenient.problem).status === "mulig"
    ? {
        status: "usikkert",
        qualified: qualified.size,
        mayQualify: [...lenient.qualified]
          .filter((dish) => !qualified.has(dish))
          .map((dish) => recipes[dish]!.recipe.id),
        relaxations,
      }
    : { status: "umulig", qualified: qualified.size, relaxations };
}

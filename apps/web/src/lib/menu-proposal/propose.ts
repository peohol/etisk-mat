import {
  DEFAULT_MEAL,
  weekdayOf,
  type IngredientPreferences,
  type IsoDate,
  type MenuRequirement,
  type PlannedDish,
} from "@etisk-mat/domain";
import { planMenu, traitsOf, type PlanRecipe } from "@etisk-mat/menu-engine";
import { isRecipeExcluded } from "@/lib/exclusions";
import { profileRequirements, recipePrice, toMenuRecipe } from "@/lib/menu-recipe";
import { priceEstimateLabel } from "@/lib/format-price";
import { timeLabel } from "@/lib/format-time";
import { recipeScale } from "@/lib/personal-portion";
import type { PlannedSides } from "@/lib/meal-calendar/sides";
import type { RecipeView } from "@/lib/recipe-data";
import { asWholeMeal, wholeMealView } from "@/lib/whole-meal";
import {
  packagedItems,
  packagesOf,
  usesLeftover,
  type DatedUse,
  type PackageChoices,
} from "./packages";
import { dinnerValue, menuWeights } from "./weights";
import { easedWishes, wishRequirements, type EasedWishes, type MenuWishes } from "./wishes";

/** En foreslått middag. Ingenting er lagret før brukeren legger den i kalenderen. */
export interface ProposedDinner {
  date: IsoDate;
  recipeId: string;
  slug: string;
  title: string;
  /** Tilbehøret retten er regnet med. Det samme som kalenderen velger når den legges inn. */
  sides: string[];
  timeLabel: string | null;
  /** Per person. Null når prisen er ukjent. */
  priceLabel: string | null;
  /** Varene retten bruker av en pakke som er åpnet til en tidligere middag. */
  leftover: { name: string; openedOn: IsoDate }[];
}

export type MenuProposal =
  | {
      status: "forslag";
      dinners: ProposedDinner[];
      /** Maten som går med for én person, alle de foreslåtte middagene til sammen. */
      priceLabel: string | null;
    }
  | {
      status: "ingen";
      /** Rettene som kanskje passer, men der en opplysning mangler eller er usikker. */
      uncertain: string[];
      /** Endringene som gjør at det går. Hver av dem er prøvd. */
      eased: EasedWishes[];
    }
  | { status: "ikke_avgjort" };

export interface ProposalInput {
  today: IsoDate;
  /** Dagene det skal foreslås middag på. */
  dates: readonly IsoDate[];
  wishes: MenuWishes;
  recipes: readonly RecipeView[];
  /** Tilbehøret, uten det brukeren unngår. */
  sides: Pick<PlannedSides, "mealOf" | "isWhole" | "sidesOf" | "portionOf">;
  packages: PackageChoices;
  preferences: IngredientPreferences;
  targetKcal: number | null;
  /** Rettene brukeren ikke vil ha forslag om, eller har takket nei til nå. */
  without: ReadonlySet<string>;
  /** Rettene i dette forslaget som skal stå. Brukes når én dag byttes. */
  keep: readonly { date: IsoDate; recipeId: string }[];
  /** Det som ligger i kalenderen fra før, også det som er laget tidligere. */
  planned: readonly PlannedDish[];
  ingredientName: (ingredientId: string) => string | undefined;
}

/** Retten slik den legges i kalenderen: til middag, med tilbehøret som passer for brukeren. */
const asPlanned = ({ id }: RecipeView) =>
  ({ recipeId: id, meal: DEFAULT_MEAL, sides: null, leftoversOf: null }) as const;

const exclusionsOf = ({ allergens, allIngredients }: RecipeView) => ({
  allergens,
  ingredientIds: allIngredients.map(({ id }) => id),
});

const averageServings = (views: readonly RecipeView[]): number =>
  views.reduce((sum, { servings }) => sum + servings, 0) / Math.max(views.length, 1) || 1;

const DAY_MS = 86_400_000;
const daysBetween = (from: IsoDate, to: IsoDate): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export function proposeMenu({
  today,
  dates,
  wishes,
  recipes,
  sides,
  packages,
  preferences,
  targetKcal,
  without,
  keep,
  planned,
  ingredientName,
}: ProposalInput): MenuProposal {
  const wanted = [...dates].sort();
  const [first, last] = [wanted[0], wanted.at(-1)];
  if (first === undefined || last === undefined)
    return { status: "forslag", dinners: [], priceLabel: null };

  /** En hel middag (docs/plans/hele-maltider.md). En rett som mangler noe den må serveres med, foreslås ikke. */
  const isDinner = (view: RecipeView): boolean =>
    view.categories?.meals.includes(DEFAULT_MEAL) === true &&
    view.categories.servingRoles.includes("hovedrett") &&
    sides.isWhole(asPlanned(view));
  const meals = recipes.map((view): RecipeView => {
    const meal = sides.mealOf(asPlanned(view));
    const { wholeMeal: _standard, ...dish } = view;
    return meal
      ? asWholeMeal({ ...dish, wholeMeal: wholeMealView(view, meal.view, meal.additions) })
      : dish;
  });
  const views = new Map(meals.map((view) => [view.id, view]));
  const scaleOf = (view: RecipeView) => recipeScale(view, view.servings, targetKcal);
  const kept = new Map(keep.map(({ date, recipeId }) => [date, recipeId]));

  const original = new Map(recipes.map((view) => [view.id, view]));
  /** Det retten bruker når den legges i kalenderen som foreslått. */
  const standardNeeds = new Map(
    recipes.map((view) => [
      view.id,
      packagesOf(view, asPlanned(view), view.servings, sides, targetKcal, packages),
    ]),
  );
  const needsOf = (dish: PlannedDish) => {
    const view = original.get(dish.recipeId);
    const servings = dish.portions.servings ?? view?.servings;
    return view && servings
      ? packagesOf(view, dish, servings, sides, targetKcal, packages)
      : new Map<string, never>();
  };

  const planRecipes = meals.map((view): PlanRecipe => ({
    recipe: toMenuRecipe(view, scaleOf(view)),
    uses: [...standardNeeds.get(view.id)!].map(([item, { amount }]) => ({
      item,
      perServing: amount,
    })),
    value: dinnerValue(view, wishes.priority, scaleOf(view)),
    facts: view.menuFacts,
    ...(isDinner(view) && !without.has(view.id) ? {} : { onlyFixed: true }),
  }));

  // Rester er gjentakelse brukeren har valgt, så de teller ikke.
  const dishes = planned.filter(({ leftoversOf }) => leftoversOf === null);
  const inPeriod = dishes.filter(({ date }) => date >= first && date <= last);
  const past = dishes.flatMap(({ date, recipeId }) => {
    const view = views.get(recipeId);
    return date < first && view
      ? [
          {
            daysBefore: daysBetween(date, first),
            dishId: recipeId,
            traits: traitsOf(view.categories, view.menuFacts),
          },
        ]
      : [];
  });

  const asUse = (date: IsoDate, needs: DatedUse["needs"]): DatedUse => ({
    date,
    day: daysBetween(first, date),
    needs,
  });
  // En laget rett åpnet pakken dagen den ble laget, også når den står på en senere dag. En rett som var planlagt, men ikke
  // er laget, har ikke åpnet noe.
  const before = dishes
    .filter(({ date, cooked }) => cooked !== null || (date < first && date >= today))
    .map((dish) => asUse(dish.cooked?.on ?? dish.date, needsOf(dish)));
  const items = packagedItems(
    before,
    [...standardNeeds.values(), ...inPeriod.map(needsOf)],
    packages,
  );

  const days = [
    ...wanted.map((date) => ({ date, fixed: kept.get(date), proposed: true, needs: undefined })),
    ...inPeriod.map((dish) => ({
      date: dish.date,
      fixed: dish.recipeId,
      proposed: false,
      needs: dish.cooked ? new Map<string, never>() : needsOf(dish),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  // Ønskene gjelder middagene som foreslås, ikke det brukeren selv har lagt inn. Gjentakelse gjelder alle dagene.
  const own = wishRequirements(wishes, wanted.length);
  const proposedOnly = <R extends MenuRequirement>(requirement: R): R =>
    requirement.kind === "no_repeats" || inPeriod.length === 0
      ? requirement
      : { ...requirement, weekdays: [...new Set(wanted.map(weekdayOf))] };
  const profile = profileRequirements(preferences);
  const result = planMenu({
    days: days.map(({ date, fixed, needs }) => ({
      date,
      servings: 1,
      ...(needs ? { uses: [...needs].map(([item, { amount }]) => ({ item, amount })) } : {}),
      ...(fixed === undefined
        ? {}
        : { fixed: views.has(fixed) ? { recipeId: fixed } : { title: "Ukjent rett" } }),
    })),
    recipes: planRecipes,
    requirements: [...profile, ...own.map(({ requirement }) => proposedOnly(requirement))],
    ingredientName,
    weights: menuWeights(wishes.priority, averageServings(meals.filter(isDinner))),
    items,
    past,
  });

  if (result.status === "ikke_avgjort") return result;
  if (result.status !== "forslag")
    return {
      status: "ingen",
      uncertain:
        result.status === "usikkert"
          ? result.mayQualify.flatMap((id) => {
              const view = views.get(id);
              // En rett som kan ha noe brukeren unngår, nevnes ikke som et alternativ.
              return view && !isRecipeExcluded(exclusionsOf(view), preferences) ? [view.title] : [];
            })
          : [],
      eased: easedWishes(own, wishes, result.relaxations, profile.length),
    };

  const proposed = result.entries.flatMap(({ date, recipeId }, index) => {
    const view = views.get(recipeId ?? "");
    return days[index]!.proposed && view && date ? [{ date, view }] : [];
  });
  const schedule = result.entries.map(({ date, recipeId }, index) =>
    asUse(date!, days[index]!.needs ?? standardNeeds.get(recipeId ?? "") ?? new Map()),
  );
  return {
    status: "forslag",
    dinners: proposed.map(({ date, view }) => ({
      date,
      recipeId: view.id,
      slug: view.slug,
      title: view.title,
      sides: view.wholeMeal?.additions.map(({ label }) => label) ?? [],
      timeLabel: timeLabel(view),
      priceLabel: priceText([{ view, scale: scaleOf(view) }]),
      leftover: usesLeftover(
        asUse(date, standardNeeds.get(view.id)!),
        [...before, ...schedule.filter((meal) => meal.date < date)],
        packages,
      ).map(({ ingredientId, openedOn }) => ({
        name: ingredientName(ingredientId) ?? ingredientId,
        openedOn,
      })),
    })),
    priceLabel: priceText(proposed.map(({ view }) => ({ view, scale: scaleOf(view) }))),
  };
}

/** Summen per person. «Minst» når prisen på en av rettene ikke er fullstendig. */
function priceText(dishes: readonly { view: RecipeView; scale: number }[]): string | null {
  let [low, high, known, complete] = [0, 0, false, true];
  for (const { view, scale } of dishes) {
    const price = recipePrice(view, scale);
    low += price?.low ?? 0;
    high += price?.high ?? 0;
    known ||= price !== null;
    complete &&= price?.complete === true;
  }
  const label = known
    ? priceEstimateLabel({
        pricePerServingNok: low,
        priceRangeLowNok: low,
        priceRangeHighNok: high,
      })
    : null;
  return label && !complete ? `minst ${label}` : label;
}

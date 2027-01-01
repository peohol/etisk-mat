import { z } from "zod";
import {
  DEFAULT_MEAL,
  INGREDIENT_CATEGORY_LABELS_NB,
  IngredientCategory,
  IsoDate,
  MenuEntry,
  MenuRequirement,
  MenuRequirementKinds,
  checkMenu,
  menuPrice,
  recipeCategoryGroups,
} from "@etisk-mat/domain";
import type { PlannedSides } from "@/lib/meal-calendar/sides";
import { profileRequirements, toMenuRecipe } from "@/lib/menu-recipe";
import type { RecipeView } from "@/lib/recipe-data";
import { aggregateShoppingList, shoppingAmount } from "@/lib/shopping-list/aggregate";
import { ingredientMeta, mealContributions } from "@/lib/shopping-list/contributions";
import { withMeal } from "@/lib/whole-meal";
import { ingredientName, type MenuData, scaleFor } from "../menu-data";
import { energyText, priceText, recipeUrl } from "../present";
import { menuTool } from "../tool";

/**
 * Kravtypene som ett flatt objekt. En union med ett skjema per type er flere ganger så lang, og noen klienter støtter
 * den ikke. Innholdet valideres med unionen etterpå.
 */
function flatRequirement() {
  const shape: Record<string, z.ZodTypeAny> = {};
  const kinds: string[] = [];
  for (const option of MenuRequirementKinds.options) {
    const { kind, level, label, weekdays, ...own } = option.shape as Record<string, z.ZodTypeAny>;
    const fields = Object.entries(own).map(
      ([name, schema]) => `${name}${schema.isOptional() ? "?" : ""}`,
    );
    const name = (kind as z.ZodLiteral<string>).value;
    kinds.push(fields.length > 0 ? `${name}(${fields.join(", ")})` : name);
    Object.assign(shape, { level, label, weekdays });
    for (const [field, schema] of Object.entries(own)) shape[field] ??= schema.optional();
  }
  const names = MenuRequirementKinds.options.map(({ shape }) => shape.kind.value);
  return z
    .object({
      kind: z
        .enum(names as [string, ...string[]])
        .describe(`Feltene hver type bruker, ? er valgfritt: ${kinds.join("; ")}.`),
      ...shape,
    })
    .strict();
}

const inputWith = <T extends z.ZodTypeAny>(requirement: T) =>
  z
    .object({
      menu: z.array(MenuEntry).min(1).max(42),
      requirements: z.array(requirement).max(30).default([]),
      shoppingDates: z
        .array(IsoDate)
        .max(14)
        .default([])
        .describe("Handledagene. Da deles varene etter hvilken handling de trengs fra."),
      ignoreProfile: z
        .boolean()
        .default(false)
        .describe(
          "Kontrollerer ikke det profilen sier at brukeren unngår. Bare når brukeren uttrykkelig ber om det.",
        ),
    })
    .strict();

const WEEKDAY = new Intl.DateTimeFormat("nb-NO", { weekday: "long", timeZone: "UTC" });

/** Den siste handledagen som ikke er etter måltidet. */
function shoppingDay(entry: MenuEntry, dates: readonly IsoDate[]): string {
  if (dates.length === 0) return "alt";
  if (entry.date === undefined) return "måltider uten dato";
  const { date } = entry;
  return dates.filter((day) => day <= date).at(-1) ?? "før første handledag";
}

/** Sier fra når retten er kategorisert til andre måltider enn det den er satt til. Det er ikke et brudd. */
function otherMeals({ meal }: MenuEntry, { categories }: RecipeView) {
  if (meal === undefined || categories === undefined || categories.meals.includes(meal)) return {};
  const labels = recipeCategoryGroups(categories)
    .find(({ key }) => key === "meals")
    ?.categories.map(({ label }) => label.toLowerCase());
  return labels ? { note: `Retten er kategorisert som ${labels.join(", ")}.` } : {};
}

/** Et måltid i menyen, med standardtilbehøret retten får når den legges i kalenderen. */
interface Meal {
  entry: MenuEntry;
  /** Retten med tilbehøret. */
  view: RecipeView;
  /** Navnene på tilbehøret. */
  sides: string[];
  /** Retten og tilbehøret, med mengder til like mange porsjoner. */
  parts: RecipeView[];
}

function mealOf(data: MenuData, sides: PlannedSides, entry: MenuEntry): Meal | undefined {
  const dish = data.recipeById.get(entry.recipeId ?? "");
  if (!dish) return undefined;
  const planned = {
    recipeId: dish.id,
    meal: entry.meal ?? DEFAULT_MEAL,
    sides: null,
    leftoversOf: null,
  };
  const extra = sides.sidesOf(planned);
  return {
    entry,
    view: withMeal(dish, sides.mealOf(planned)),
    sides: extra?.additions.map(({ label }) => label) ?? [],
    parts: extra ? [dish, extra.view] : [dish],
  };
}

/** Varene menyen trenger, summert per handling med samme regel som handlelista på nettstedet. */
function shoppingNeeds(data: MenuData, meals: readonly Meal[], dates: readonly IsoDate[]) {
  const byDay = new Map<string, Meal[]>();
  for (const meal of meals) {
    const day = shoppingDay(meal.entry, dates);
    byDay.set(day, [...(byDay.get(day) ?? []), meal]);
  }
  return Object.fromEntries(
    [...byDay]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, dishes]) => {
        const list = aggregateShoppingList({
          contributions: dishes.flatMap(({ entry, view, parts }) =>
            mealContributions(
              parts,
              scaleFor(data, view, entry.servings),
              data.recipeFilters.quantityMode,
            ),
          ),
          metaById: ingredientMeta(dishes.flatMap(({ parts }) => parts)),
          checkedIngredientIds: data.pantry,
          categoryOrder: IngredientCategory.options,
          categoryLabels: INGREDIENT_CATEGORY_LABELS_NB,
        });
        const items = list.groups.flatMap((group) => group.items);
        const text = (item: (typeof items)[number]) =>
          `${item.name}: ${shoppingAmount(item) ?? "mengde ikke oppgitt"}`;
        return [
          day,
          {
            buy: items.filter(({ checked }) => !checked).map(text),
            checkAtHome: items.filter(({ checked }) => checked).map(text),
          },
        ];
      }),
  );
}

export const checkMenuTool = menuTool({
  name: "check_menu",
  title: "Kontroller menyen",
  description:
    "Kontrollerer et menyforslag mot brukerens krav og ønsker, og regner ut pris og varer. Alt gjelder retten med tilbehøret i `servedWith`, som følger med når den legges i kalenderen. Det brukeren unngår i profilen, kontrolleres alltid. Lagrer ingenting. Svaret er oppfylt, brutt eller uavklart per krav. Pris og mengder er omtrentlige. Handlelisten har hele pakker og stykker når de er kjent, mens prisen gjelder det rettene bruker. «Minst» betyr at en rett ikke oppgir mengden.",
  input: inputWith(MenuRequirement),
  advertised: inputWith(flatRequirement()),
  async run(data, { menu, requirements, shoppingDates, ignoreProfile }) {
    const sides = await data.loadSides();
    const meals = menu.map((entry) => mealOf(data, sides, entry));
    const recipes = new Map(
      meals.flatMap((meal) =>
        meal ? [[meal.entry, toMenuRecipe(meal.view, scaleFor(data, meal.view))] as const] : [],
      ),
    );
    const recipeOf = (entry: MenuEntry) => recipes.get(entry);
    const fromProfile = ignoreProfile ? [] : profileRequirements(data.preferences);
    const saved = new Set(data.preferences.excludedIngredientIds);
    const check = checkMenu(menu, [...fromProfile, ...requirements], recipeOf, (id) =>
      data.ingredientById.has(id) || saved.has(id) ? ingredientName(data, id) : undefined,
    );
    const dish = (entry: MenuEntry) => recipeOf(entry)?.title ?? entry.title ?? "";
    const mealName = (entry: MenuEntry) =>
      [
        ...(entry.date ? [`${WEEKDAY.format(new Date(entry.date))} ${entry.date}`] : []),
        dish(entry),
      ].join(": ");
    const price = menuPrice(menu.map((entry) => ({ entry, recipe: recipeOf(entry) ?? null })));
    return {
      status: check.status,
      ...(ignoreProfile
        ? { note: "Det profilen sier at brukeren unngår, er ikke kontrollert." }
        : {}),
      results: check.results.map(({ requirement, status, reason, findings }) => ({
        kind: requirement.kind,
        level: requirement.level,
        ...(requirement.label ? { label: requirement.label } : {}),
        status,
        reason,
        ...(findings.length > 0
          ? {
              meals: findings.map(
                (finding) =>
                  `${mealName(menu[finding.entry]!)}: ${finding.status}. ${finding.reason}`,
              ),
            }
          : {}),
      })),
      ...(check.conflicts.length > 0 ? { conflicts: check.conflicts } : {}),
      meals: menu.map((entry, index) => {
        const { view, sides } = meals[index] ?? {};
        return {
          meal: mealName(entry),
          ...(view
            ? {
                url: recipeUrl(view),
                ...(sides?.length ? { servedWith: sides } : {}),
                servings: entry.servings ?? view.servings,
                energyPerServing: energyText(view, scaleFor(data, view)),
                ...otherMeals(entry, view),
              }
            : { note: "Ikke en av våre oppskrifter, så den er ikke med i pris og varer." }),
        };
      }),
      foodCost: priceText(price.high > 0 ? price : null),
      shopping: shoppingNeeds(
        data,
        meals.flatMap((meal) => meal ?? []),
        [...shoppingDates].sort(),
      ),
    };
  },
});

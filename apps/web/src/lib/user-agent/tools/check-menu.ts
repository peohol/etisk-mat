import { z } from "zod";
import {
  INGREDIENT_CATEGORY_LABELS_NB,
  IngredientCategory,
  IsoDate,
  MENU_SCORE_DIMENSIONS,
  MenuEntry,
  MenuRequirement,
  MenuRequirementKinds,
  checkMenu,
  menuPrice,
  type MenuRecipe,
  type MenuScoreDimension,
  recipeCategoryGroups,
} from "@etisk-mat/domain";
import { scoreState } from "@etisk-mat/ui";
import type { RecipeView } from "@/lib/recipe-data";
import { aggregateShoppingList, shoppingAmount } from "@/lib/shopping-list/aggregate";
import { ingredientMeta, recipeContributions } from "@/lib/shopping-list/contributions";
import { ingredientName, type MenuData, scaleFor } from "../menu-data";
import { energyText, priceText, recipePrice, recipeUrl } from "../present";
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

/** Det brukeren har lagret at hen unngår, som krav. Hele varegrupper er et ønske, for de styrer bytter. */
function profileRequirements({ preferences }: MenuData): MenuRequirement[] {
  const label = "Fra matprofilen";
  const { excludedAllergens, excludedIngredientIds, excludedCategories } = preferences;
  return [
    ...(excludedAllergens.length > 0
      ? [{ kind: "avoid_allergens", level: "krav", label, allergens: excludedAllergens } as const]
      : []),
    ...(excludedIngredientIds.length > 0
      ? [
          {
            kind: "avoid_ingredients",
            level: "krav",
            label,
            ingredientIds: excludedIngredientIds,
          } as const,
        ]
      : []),
    ...(excludedCategories.length > 0
      ? [
          {
            kind: "avoid_ingredient_categories",
            level: "onske",
            label,
            categories: excludedCategories,
          } as const,
        ]
      : []),
  ];
}

function toMenuRecipe(view: RecipeView, factor: number): MenuRecipe {
  const scores: Partial<Record<MenuScoreDimension, { value: number; preliminary: boolean }>> = {};
  for (const dimension of MENU_SCORE_DIMENSIONS) {
    const state = scoreState(view.scores.find((score) => score.dimension === dimension));
    if (state.value !== undefined) {
      scores[dimension] = { value: state.value, preliminary: state.kind === "preliminary" };
    }
  }
  return {
    id: view.id,
    title: view.title,
    ingredients: view.allIngredients,
    allergens: view.allergens,
    diet: view.diet,
    ingredientsKnown: view.ingredientsKnown,
    dietCondition: view.dietCondition,
    categories: view.categories,
    totalTimeMinutes: view.totalTimeMinutes,
    time: view.menuFacts?.time,
    scores,
    servings: view.servings,
    price: recipePrice(view, factor),
  };
}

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

/** Varene menyen trenger, summert per handling med samme regel som handlelista på nettstedet. */
function shoppingNeeds(data: MenuData, menu: readonly MenuEntry[], dates: readonly IsoDate[]) {
  const byDay = new Map<string, { view: RecipeView; scale: number }[]>();
  for (const entry of menu) {
    const view = entry.recipeId === undefined ? undefined : data.recipeById.get(entry.recipeId);
    if (view === undefined) continue;
    const day = shoppingDay(entry, dates);
    const scale = scaleFor(data, view, entry.servings);
    byDay.set(day, [...(byDay.get(day) ?? []), { view, scale }]);
  }
  return Object.fromEntries(
    [...byDay]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, dishes]) => {
        const list = aggregateShoppingList({
          contributions: dishes.flatMap(({ view, scale }) =>
            recipeContributions(view, scale, data.recipeFilters.quantityMode),
          ),
          metaById: ingredientMeta(dishes.map(({ view }) => view)),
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
    "Kontrollerer et menyforslag mot brukerens krav og ønsker, og regner ut pris og varer. Det brukeren unngår i profilen, kontrolleres alltid. Lagrer ingenting. Svaret er oppfylt, brutt eller uavklart per krav. Pris og mengder er omtrentlige. Handlelisten har hele pakker og stykker når de er kjent, mens prisen gjelder det rettene bruker. «Minst» betyr at en rett ikke oppgir mengden.",
  input: inputWith(MenuRequirement),
  advertised: inputWith(flatRequirement()),
  run(data, { menu, requirements, shoppingDates, ignoreProfile }) {
    const recipesById = new Map(
      menu.flatMap(({ recipeId }) => {
        const view = recipeId === undefined ? undefined : data.recipeById.get(recipeId);
        return view ? [[view.id, toMenuRecipe(view, scaleFor(data, view))] as const] : [];
      }),
    );
    const fromProfile = ignoreProfile ? [] : profileRequirements(data);
    const saved = new Set(data.preferences.excludedIngredientIds);
    const check = checkMenu(menu, [...fromProfile, ...requirements], recipesById, (id) =>
      data.ingredientById.has(id) || saved.has(id) ? ingredientName(data, id) : undefined,
    );
    const dish = ({ recipeId, title }: MenuEntry) =>
      (recipeId === undefined ? title : recipesById.get(recipeId)?.title) ?? "";
    const mealName = (entry: MenuEntry) =>
      [
        ...(entry.date ? [`${WEEKDAY.format(new Date(entry.date))} ${entry.date}`] : []),
        dish(entry),
      ].join(": ");
    const price = menuPrice(
      menu.map((entry) => ({ entry, recipe: recipesById.get(entry.recipeId ?? "") ?? null })),
    );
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
      meals: menu.map((entry) => {
        const view = entry.recipeId === undefined ? undefined : data.recipeById.get(entry.recipeId);
        return {
          meal: mealName(entry),
          ...(view
            ? {
                url: recipeUrl(view),
                servings: entry.servings ?? view.servings,
                energyPerServing: energyText(view, scaleFor(data, view)),
                ...otherMeals(entry, view),
              }
            : { note: "Ikke en av våre oppskrifter, så den er ikke med i pris og varer." }),
        };
      }),
      foodCost: priceText(price.high > 0 ? price : null),
      shopping: shoppingNeeds(data, menu, [...shoppingDates].sort()),
    };
  },
});

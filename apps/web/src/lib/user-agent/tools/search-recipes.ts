import { z } from "zod";
import type { RECIPE_CATEGORY_DIMENSIONS } from "@etisk-mat/domain";
import { defaultTargetKcal } from "@/lib/personal-portion";
import {
  Allergen,
  Id,
  RecipeDiet,
  RecipeSortDirection,
  currentSortKey,
  matchRecipesByPantry,
  recipeCategoryIds,
  recipeMinutes,
  withinMinutes,
  type RecipeSortKey,
} from "@etisk-mat/domain";
import { partitionByExclusions } from "@/lib/exclusions";
import {
  SORT_OPTIONS,
  filterRecipes,
  minimumScores,
  sortRecipes,
  type RecipeListItem,
} from "@/lib/recipe-list";
import { ingredientName, type MenuData, scaleFor } from "../menu-data";
import { recipeSummary } from "../present";
import { assertKnownIngredients, menuTool } from "../tool";

type SearchSort = Exclude<RecipeSortKey, "rating"> | "at-home";

/** Sorteringene på nettstedet, og etter hva brukeren har hjemme. Brukervurderinger hentes ikke hit. */
export const SORTS: readonly [SearchSort, string][] = [
  ...SORT_OPTIONS.filter(
    (option): option is [Exclude<RecipeSortKey, "rating">, string] => option[0] !== "rating",
  ),
  ["at-home", "Bruker mest av det brukeren har hjemme"],
];

const MinScore = z.number().min(0).max(100);
const Ids = z.array(Id).min(1).max(40);

const categoryFilter = <K extends (typeof RECIPE_CATEGORY_DIMENSIONS)[number]["key"]>(key: K) =>
  z.array(z.enum(recipeCategoryIds(key))).min(1);

/** Kriteriene som avgjør hvilke retter som er med. */
const Criteria = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe("Ord i navn, varer eller merkelapper."),
  meals: categoryFilter("meals").optional().describe("Minst én av disse. Samme for de to neste."),
  servingRoles: categoryFilter("servingRoles").optional(),
  dishTypes: categoryFilter("dishTypes").optional(),
  diet: RecipeDiet.optional().describe("vegetarisk tar med veganske retter."),
  maxTotalMinutes: z.number().int().positive().max(1440).optional(),
  avoidAllergens: z.array(Allergen).min(1).optional(),
  avoidIngredientIds: Ids.optional(),
  useIngredientIds: Ids.optional().describe("Retter som bruker minst én av disse, flest først."),
  minHealth: MinScore.optional(),
  minEnvironment: MinScore.optional(),
  minWelfare: MinScore.optional(),
  minEthics: MinScore.optional(),
});
type Criteria = z.infer<typeof Criteria>;

const Input = Criteria.extend({
  ignoreProfile: z
    .boolean()
    .default(false)
    .describe("Tar med retter profilen skjuler. Bare når brukeren uttrykkelig ber om det."),
  excludeRecipeIds: z.array(Id).max(60).default([]).describe("Retter du alt har vurdert."),
  sort: z.preprocess(
    currentSortKey,
    z.enum(SORTS.map(([key]) => key) as [SearchSort, ...SearchSort[]]).default("relevance"),
  ),
  sortDirection: RecipeSortDirection.optional().describe("Standard: billigst eller best først."),
  limit: z.number().int().min(1).max(25).default(10),
  offset: z.number().int().min(0).default(0),
}).strict();

type Entry = MenuData["recipes"][number];

/** Rettene som passer. Det nettstedet også kan filtrere på, avgjøres av `filterRecipes`, så treffene er de samme. */
function matching(entries: readonly Entry[], criteria: Criteria): Entry[] {
  const onSite = new Set(
    filterRecipes(
      entries.map(({ item }) => item),
      {
        query: criteria.query ?? "",
        filters: {
          categories: {
            meals: criteria.meals ?? [],
            servingRoles: criteria.servingRoles ?? [],
            dishTypes: criteria.dishTypes ?? [],
          },
          diet: criteria.diet ?? null,
          ...minimumScores(criteria),
        },
        exclusion: { excludedAllergens: [], excludedIngredientIds: [] },
        showExcluded: true,
      },
    ).matching,
  );
  const wanted = partitionByExclusions(
    entries.filter(({ item }) => onSite.has(item)).map((entry) => ({ ...entry.item, entry })),
    {
      excludedAllergens: criteria.avoidAllergens ?? [],
      excludedIngredientIds: criteria.avoidIngredientIds ?? [],
    },
  ).visible.map(({ entry }) => entry);
  const { maxTotalMinutes, useIngredientIds } = criteria;
  return wanted.filter(
    ({ view }) =>
      (maxTotalMinutes === undefined || fitsTime(view, maxTotalMinutes) === "ja") &&
      (useIngredientIds === undefined ||
        view.allIngredients.some(({ id }) => useIngredientIds.includes(id))),
  );
}

/** Ukjent tid, og et anslag der grensen ligger inne i spennet, er begge usikre. */
function fitsTime(view: Entry["view"], maxMinutes: number) {
  const minutes = recipeMinutes({
    totalTimeMinutes: view.totalTimeMinutes,
    time: view.menuFacts?.time,
  });
  return minutes === null ? "usikkert" : withinMinutes(minutes.total, maxMinutes);
}

/**
 * Retter som ellers passer, men mangler opplysningen kriteriet trenger. De er ikke med i treffene, og agenten får
 * vite hvor mange det gjelder, så et manglende tall ikke leses som et nei.
 */
function undecided(entries: readonly Entry[], criteria: Criteria) {
  const lacks: Partial<Record<keyof Criteria, (view: Entry["view"]) => boolean>> = {
    maxTotalMinutes: (view) =>
      criteria.maxTotalMinutes !== undefined &&
      fitsTime(view, criteria.maxTotalMinutes) === "usikkert",
    diet: (view) => view.diet === null && (view.dietCondition !== null || !view.ingredientsKnown),
  };
  return Object.fromEntries(
    Object.entries(lacks).flatMap(([key, isUnknown]) => {
      if (criteria[key as keyof Criteria] === undefined) return [];
      const rest = matching(entries, { ...criteria, [key]: undefined });
      const count = rest.filter(({ view }) => isUnknown(view)).length;
      return count > 0 ? [[key, count]] : [];
    }),
  );
}

/** Hvor mange flere treff det blir uten hvert enkelt kriterium, så agenten kan foreslå noe konkret. */
function relaxations(entries: readonly Entry[], criteria: Criteria, hits: number) {
  const used = Object.keys(criteria).filter((key) => criteria[key as keyof Criteria] !== undefined);
  return Object.fromEntries(
    used.flatMap((key) => {
      const extra = matching(entries, { ...criteria, [key]: undefined }).length - hits;
      return extra > 0 ? [[key, extra]] : [];
    }),
  );
}

function sorted(
  data: MenuData,
  entries: readonly Entry[],
  sort: SearchSort,
  direction: RecipeSortDirection | undefined,
  useIngredientIds: readonly string[],
): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.view.id, entry]));
  if (sort === "at-home") {
    return pantryMatches(data, entries).flatMap(({ recipeId }) => byId.get(recipeId) ?? []);
  }
  if (sort === "relevance") {
    const used = ({ view }: Entry) =>
      view.allIngredients.filter(({ id }) => useIngredientIds.includes(id)).length;
    return [...entries].sort((a, b) => used(b) - used(a));
  }
  const byItem = new Map<RecipeListItem, Entry>(entries.map((entry) => [entry.item, entry]));
  return sortRecipes(
    entries.map(({ item }) => item),
    sort,
    direction ?? (sort === "price" ? "asc" : "desc"),
    defaultTargetKcal(data.recipeFilters),
  ).flatMap((item) => byItem.get(item) ?? []);
}

/** Samme regel som «Hva kan jeg lage?». */
const pantryMatches = (data: MenuData, entries: readonly Entry[]) =>
  matchRecipesByPantry({
    recipes: entries.map(({ view }) => view),
    availableIngredientIds: [...data.pantry],
    ingredientsById: data.ingredientById,
    preferences: data.preferences,
  });

export const searchRecipesTool = menuTool({
  name: "search_recipes",
  title: "Søk i oppskriftene",
  description:
    "Søker i oppskriftene med de samme filtrene som nettstedet. Alle kriterier må være oppfylt. Retter som strider mot det brukeren unngår, er skjult, også når innholdet er usikkert. leftOutAsUnknown er retter som kanskje passer, men mangler opplysningen. Ved få treff viser moreWithout hvor mange flere det blir uten hvert kriterium. Er det tomt, må flere kriterier endres samtidig.",
  input: Input,
  run(data, input) {
    const { ignoreProfile, excludeRecipeIds, sort, sortDirection, limit, offset, ...criteria } =
      input;
    const useIngredientIds = criteria.useIngredientIds ?? [];
    assertKnownIngredients(data, [...useIngredientIds, ...(criteria.avoidIngredientIds ?? [])]);

    const candidates = data.recipes.filter(({ view }) => !excludeRecipeIds.includes(view.id));
    const hiddenItems = new Set(
      ignoreProfile
        ? []
        : partitionByExclusions(
            candidates.map(({ item }) => item),
            data.preferences,
          ).hidden,
    );
    const allowed = candidates.filter(({ item }) => !hiddenItems.has(item));
    const hits = matching(allowed, criteria);
    const hidden = matching(candidates, criteria).length - hits.length;
    const page = sorted(data, hits, sort, sortDirection, useIngredientIds).slice(
      offset,
      offset + limit,
    );
    const pantryById = new Map(
      sort === "at-home"
        ? pantryMatches(data, page).map((match) => [match.recipeId, match] as const)
        : [],
    );
    const unknown = undecided(allowed, criteria);
    const names = (ids: readonly string[]) => ids.map((id) => ingredientName(data, id));

    return {
      total: hits.length,
      ...(hidden > 0 ? { hiddenByProfile: hidden } : {}),
      ...(Object.keys(unknown).length > 0 ? { leftOutAsUnknown: unknown } : {}),
      ...(hits.length < limit ? { moreWithout: relaxations(allowed, criteria, hits.length) } : {}),
      recipes: page.map(({ view }) => {
        const pantry = pantryById.get(view.id);
        const uses = view.allIngredients.filter(({ id }) => useIngredientIds.includes(id));
        return {
          ...recipeSummary(view, scaleFor(data, view)),
          ...(uses.length > 0 ? { uses: uses.map(({ name }) => name) } : {}),
          ...(pantry
            ? {
                hasAtHome: names(pantry.available),
                ...(pantry.substituted.length > 0
                  ? {
                      canSubstitute: pantry.substituted.map(({ ingredientId, withIngredientId }) =>
                        names([ingredientId, withIngredientId]).join(" → "),
                      ),
                    }
                  : {}),
                missing: names(pantry.missing),
              }
            : {}),
        };
      }),
    };
  },
});

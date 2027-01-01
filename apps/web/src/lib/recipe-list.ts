import {
  personalPortionFactor,
  NO_RECIPE_CATEGORIES,
  countRecipeCategories,
  dietSatisfies,
  matchesRecipeCategories,
} from "@etisk-mat/domain";
import type {
  PersonalPortion,
  RecipeAllergens,
  RecipeCategories,
  RecipeCategoryCounts,
  RecipeDiet,
  RecipeFilterPreferences,
  RecipeSortDirection,
  RecipeSortKey,
  Score,
  ScoreDimension,
} from "@etisk-mat/domain";
import { valueForMoney } from "@etisk-mat/scoring";
import { displayedRatingAverage, displayedScoreValue, scoreState } from "@etisk-mat/ui";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { partitionByExclusions, type ExclusionPrefs } from "@/lib/exclusions";
import { priceEstimateDisplay } from "@/lib/format-price";

/* Filtrering og sortering av oppskrifter, felles for oppskriftslista og verktøyene brukerens egen KI-agent har
   (#835). Ren logikk uten React, så begge får de samme treffene. */

export interface RecipeListItem {
  id: string;
  slug: string;
  title: string;
  description?: string;
  servings: number;
  /** «25 min» eller «20–35 min (anslått)». Null når tiden er ukjent. */
  timeLabel: string | null;
  pricePerServingNok?: number;
  /** Typisk kr/porsjon-spenn (lav/høy) – vises som spenn på kortene når båndet finnes. */
  priceRangeLowNok?: number;
  priceRangeHighNok?: number;
  /** Kr per porsjon uten avrunding, til «Mest for pengene» (`RecipeView.comparablePriceNok`). */
  comparablePriceNok?: number;
  /** De samme tallene for måltidet med standardtilbehøret, når retten har noe. Bare til «Mest for pengene». */
  wholeMeal?: Pick<RecipeListItem, "scores" | "comparablePriceNok" | "personalPortion">;
  /** Hva et kcal-mål gjelder for retten, til prisen i søket. `null` når for lite av energien er kjent. */
  personalPortion: PersonalPortion | null;
  /** Måltid, serveringsrolle og rettstype (#825). Mangler til oppskriften er kategorisert. */
  categories?: RecipeCategories;
  scores: Score[];
  /** Kostmerket når det er sikkert, ellers null. */
  diet: RecipeDiet | null;
  dietChips: RecipeCardChip[];
  rating?: { average: number; count: number };
  searchText: string;
  /** Distinkte ingrediens-id-er i retten (for «unngå bestemte ingredienser»-filteret). */
  ingredientIds: string[];
  /** Allergenene i retten, også de som varierer mellom merker eller er ukjente. */
  allergens: RecipeAllergens;
  /** Miniatyrbilde (ADR 0150) – vises nederst på kortet når det finnes. */
  imageUrl?: string;
}

/** Filter-delmengde (kategorier/kosthold/min-skårer). Sortering og kcal-mål huskes separat på recipeFilters. */
export interface Filters extends Record<MinScoreKey, number> {
  categories: RecipeCategories;
  /** `null` = alle retter. */
  diet: RecipeDiet | null;
}

/** Valgene i kostfilteret. «Vegetar» tar med veganske retter. */
export const DIET_OPTIONS: readonly [RecipeDiet | null, string][] = [
  [null, "Alle"],
  ["vegetarisk", "Vegetar"],
  ["vegansk", "Vegansk"],
];

/** Minsteskårene det kan filtreres på, i samme rekkefølge som skårene på kortene. */
export const MIN_SCORE_FILTERS = [
  { key: "minHealth", dimension: "health", label: "Minimum helseskår" },
  { key: "minEnvironment", dimension: "environment", label: "Minimum miljøskår" },
  { key: "minWelfare", dimension: "welfare", label: "Minimum dyrevelferdsskår" },
  { key: "minEthics", dimension: "ethics", label: "Minimum etikkskår" },
] as const satisfies readonly {
  key: keyof RecipeFilterPreferences;
  dimension: ScoreDimension;
  label: string;
}[];
type MinScoreKey = (typeof MIN_SCORE_FILTERS)[number]["key"];

/** Bare minsteskårene fra lagrede valg eller søkekriterier. 0 = ingen grense. */
export function minimumScores(
  from: Partial<Record<MinScoreKey, number>>,
): Record<MinScoreKey, number> {
  return Object.fromEntries(MIN_SCORE_FILTERS.map(({ key }) => [key, from[key] ?? 0])) as Record<
    MinScoreKey,
    number
  >;
}

export const DEFAULT_FILTERS: Filters = {
  categories: NO_RECIPE_CATEGORIES,
  diet: null,
  ...minimumScores({}),
};

/**
 * Sorteringsnøkler (domenet er kilde til sannhet). Alle sorteringer med pris bruker det
 * kcal-skalerte kr/porsjon-estimatet, så de følger kcal-målet i søket.
 */
export type SortKey = RecipeSortKey;
type SortDir = RecipeSortDirection;

export const SORT_OPTIONS: [SortKey, string][] = [
  ["relevance", "Relevans"],
  ["rating", "Brukervurdering"],
  ["price", "Pris"],
  ["health", "Helseskår"],
  ["environment", "Miljøskår"],
  ["welfare", "Dyrevelferdsskår"],
  ["ethics", "Etikkskår"],
  ["value-for-money", "Mest for pengene"],
];

/** Kort forklaring under sorteringsvalget, der navnet ikke sier nok. */
export const SORT_NOTES: Partial<Record<SortKey, string>> = {
  "value-for-money":
    "Prioriterer retter med høy etikkskår og lav pris, regnet med tilbehøret når retten trenger eller bør ha det. Prisforskjeller betyr mindre når rettene allerede er billige. Prisene er anslag, så små forskjeller i rekkefølgen betyr lite.",
};

/**
 * Verdien en oppskrift sorteres på. `value` er det AVRUNDEDE tallet slik det vises (ingen falsk
 * presisjon: to oppskrifter som vises likt, rangeres likt). Unntaket er «Mest for pengene», som ikke vises som tall
 * og regnes uten avrunding. `preliminary` = bygger på en foreløpig skår (lav sikkerhet) og sorteres etter de sikre.
 */
export interface SortValue {
  value: number;
  preliminary: boolean;
}

/** Skåren slik den vises («~72»), eller null når den mangler. */
function dimensionSortValue(item: RecipeListItem, dimension: ScoreDimension): SortValue | null {
  const state = scoreState(item.scores.find((s) => s.dimension === dimension));
  const value = displayedScoreValue(state);
  return value == null ? null : { value, preliminary: state.kind === "preliminary" };
}

/**
 * Kcal-skalert kr/porsjon slik det vises (avrundet etter `format-price.ts`). Et spenn sorteres på
 * midten av de viste endene, så like etiketter («ca. 20—30 kr») gir samme verdi. Null uten pris.
 */
function displayedPrice(item: RecipeListItem, targetKcal: number | null): number | null {
  const shown = priceEstimateDisplay(item, personalPortionFactor(targetKcal, item.personalPortion));
  return shown == null ? null : (shown.low + shown.high) / 2;
}

/**
 * «Mest for pengene», av etikkskåren og prisen uten avrunding. Null når ett av dem mangler. Hele måltider sammenlignes: uten
 * risen taper en rett som spises med ris, mot en der risen er en linje.
 */
function valueForMoneySortValue(item: RecipeListItem, targetKcal: number | null): SortValue | null {
  const { scores, comparablePriceNok, personalPortion } = item.wholeMeal ?? item;
  const ethics = scores.find((s) => s.dimension === "ethics");
  // Uten energi kan porsjonen ikke skaleres til kcal-målet, og prisen kan ikke sammenlignes med de andres.
  if (targetKcal !== null && !personalPortion) return null;
  const scale = personalPortionFactor(targetKcal, personalPortion);
  const value = valueForMoney({
    ethics: ethics?.value,
    nokPerServing: comparablePriceNok && comparablePriceNok * scale,
  });
  return value === undefined
    ? null
    : { value, preliminary: scoreState(ethics).kind === "preliminary" };
}

/** Tallet en oppskrift sorteres på for en gitt nøkkel. `null` = mangler → havner bakerst. */
export function sortMetric(
  item: RecipeListItem,
  key: SortKey,
  targetKcal: number | null,
): SortValue | null {
  switch (key) {
    case "rating":
      return item.rating && item.rating.count > 0
        ? { value: displayedRatingAverage(item.rating.average), preliminary: false }
        : null;
    case "price": {
      const price = displayedPrice(item, targetKcal);
      return price == null ? null : { value: price, preliminary: false };
    }
    case "health":
    case "environment":
    case "welfare":
    case "ethics":
      return dimensionSortValue(item, key);
    case "value-for-money":
      return valueForMoneySortValue(item, targetKcal);
    default:
      return null;
  }
}

/** Rekkefølge uavhengig av retning: sikre verdier først, så foreløpige, så manglende. */
function sortTier(value: SortValue | null): number {
  if (value == null) return 2;
  return value.preliminary ? 1 : 0;
}

const titleCollator = new Intl.Collator("nb-NO");

/**
 * Sorterer etter valgt nøkkel/retning på verdiene fra `sortMetric`. Sikre verdier kommer før
 * foreløpige og manglende uansett retning; like verdier ordnes etter tittel (stabil rekkefølge).
 * «relevance» beholder rekkefølgen.
 */
export function sortRecipes(
  list: RecipeListItem[],
  key: SortKey,
  dir: SortDir,
  targetKcal: number | null,
): RecipeListItem[] {
  if (key === "relevance") return list;
  return list
    .map((item) => ({ item, metric: sortMetric(item, key, targetKcal) }))
    .sort((a, b) => {
      const tier = sortTier(a.metric) - sortTier(b.metric);
      if (tier !== 0) return tier;
      if (a.metric && b.metric && a.metric.value !== b.metric.value)
        return dir === "asc" ? a.metric.value - b.metric.value : b.metric.value - a.metric.value;
      return titleCollator.compare(a.item.title, b.item.title);
    })
    .map(({ item }) => item);
}

function matchesOtherFilters(item: RecipeListItem, query: string, filters: Filters): boolean {
  if (query && !item.searchText.includes(query)) return false;
  if (filters.diet !== null && !dietSatisfies(item.diet, filters.diet)) return false;
  return MIN_SCORE_FILTERS.every(({ key, dimension }) => {
    if (filters[key] <= 0) return true;
    // Tallet slik det vises, som i sorteringen: en skår leseren ser som 65, passer «minst 65».
    const value = dimensionSortValue(item, dimension)?.value;
    return value !== undefined && value >= filters[key];
  });
}

/**
 * Oppskriftene som passer søket og filtrene, og antall treff per kategori. Tallene regnes av de samme
 * oppskriftene leseren ser: retter som er skjult av allergenvalgene, telles bare når de vises likevel.
 */
export function filterRecipes(
  items: readonly RecipeListItem[],
  {
    query,
    filters,
    exclusion,
    showExcluded,
  }: { query: string; filters: Filters; exclusion: ExclusionPrefs; showExcluded: boolean },
): { matching: RecipeListItem[]; counts: RecipeCategoryCounts } {
  const q = query.trim().toLowerCase();
  const others = items.filter((item) => matchesOtherFilters(item, q, filters));
  const counted = showExcluded ? others : partitionByExclusions(others, exclusion).visible;
  return {
    matching: others.filter((item) => matchesRecipeCategories(item.categories, filters.categories)),
    counts: countRecipeCategories(counted, filters.categories),
  };
}

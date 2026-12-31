import {
  NO_RECIPE_CATEGORIES,
  countRecipeCategories,
  dietSatisfies,
  matchesRecipeCategories,
} from "@etisk-mat/domain";
import type {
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
import { energyScaleFactor } from "@/lib/energy-scaling";
import { partitionByExclusions, type ExclusionPrefs } from "@/lib/exclusions";
import { priceEstimateDisplay } from "@/lib/format-price";
import { roundToSignificantDigits } from "@/lib/format-quantity";

/* Filtrering og sortering av oppskrifter, felles for oppskriftslista og verktøyene brukerens egen KI-agent har
   (#835). Ren logikk uten React, så begge får de samme treffene. */

export interface RecipeListItem {
  id: string;
  slug: string;
  title: string;
  description?: string;
  servings: number;
  totalTimeMinutes?: number;
  pricePerServingNok?: number;
  /** Typisk kr/porsjon-spenn (lav/høy) – vises som spenn på kortene når båndet finnes. */
  priceRangeLowNok?: number;
  priceRangeHighNok?: number;
  /** Kr per porsjon uten avrunding, til «Mest for pengene» (`RecipeView.comparablePriceNok`). */
  comparablePriceNok?: number;
  /** Naturlig energi (kcal) per porsjon når fullt kildebelagt – for kcal-mål-skalering i søket. */
  energyPerServingKcal: number | null;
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
 * Sorteringsnøkler (domenet er kilde til sannhet). «ratio-*» = skår per krone. Alle sorteringer med pris bruker det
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
  ["ratio-environment", "Miljø per krone"],
  ["ratio-welfare", "Dyrevelferd per krone"],
];

/** Forbehold når man sorterer på skår per krone. */
const RATIO_CAVEAT =
  "Grovt anslag: skåren deles på en usikker pris, så små forskjeller i rekkefølgen betyr lite.";

/** Kort forklaring under sorteringsvalget, der navnet ikke sier nok. */
export const SORT_NOTES: Partial<Record<SortKey, string>> = {
  "value-for-money":
    "Prioriterer retter med høy etikkskår og lav pris. Prisforskjeller betyr mindre når rettene allerede er billige. Prisene er anslag, så små forskjeller i rekkefølgen betyr lite.",
  "ratio-environment": RATIO_CAVEAT,
  "ratio-welfare": RATIO_CAVEAT,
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
  const shown = priceEstimateDisplay(
    item,
    energyScaleFactor(targetKcal, item.energyPerServingKcal),
  );
  return shown == null ? null : (shown.low + shown.high) / 2;
}

/** «Mest for pengene», av etikkskåren og prisen uten avrunding. Null når ett av dem mangler. */
function valueForMoneySortValue(item: RecipeListItem, targetKcal: number | null): SortValue | null {
  const ethics = item.scores.find((s) => s.dimension === "ethics");
  // Uten energi kan porsjonen ikke skaleres til kcal-målet, og prisen kan ikke sammenlignes med de andres.
  if (targetKcal !== null && !item.energyPerServingKcal) return null;
  const scale = energyScaleFactor(targetKcal, item.energyPerServingKcal);
  const value = valueForMoney({
    ethics: ethics?.value,
    nokPerServing: item.comparablePriceNok && item.comparablePriceNok * scale,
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
    case "ratio-environment":
    case "ratio-welfare": {
      // Skår per krone deler to usikre anslag. Vi deler de viste tallene og runder kvotienten grovt
      // (to gjeldende siffer), så bare tydelige forskjeller gir ulik rang (se RATIO_CAVEAT).
      const score = dimensionSortValue(item, key.slice("ratio-".length) as ScoreDimension);
      const price = displayedPrice(item, targetKcal);
      if (score == null || price == null || price <= 0) return null;
      return {
        value: roundToSignificantDigits(score.value / price, 2),
        preliminary: score.preliminary,
      };
    }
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

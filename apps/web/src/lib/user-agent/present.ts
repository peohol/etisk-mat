import { ALLERGEN_LABELS_NB, type RecipeAllergens } from "@etisk-mat/domain";
import { DETAIL_DIMENSIONS, displayedScoreValue, scoreState } from "@etisk-mat/ui";
import { priceEstimateLabel } from "@/lib/format-price";
import {
  countedWeightText,
  estimateText,
  fmtQty,
  formatEnvironmentValue,
} from "@/lib/format-quantity";
import { servingsLabel } from "@/lib/format-servings";
import { difficultyLabel, roundedRange, timeLabel } from "@/lib/format-time";
import { measuredAmountText, type ShownQuantities } from "@/lib/practical-quantities";
import type { RecipeView } from "@/lib/recipe-data";
import { resolveSiteUrl } from "@/lib/site-url";

/* Oppskriftene slik agenten får dem: korte, avrundet som på nettstedet og med forbeholdene i selve verdien, så de
   ikke forsvinner når agenten gjengir dem. */

export const recipeUrl = (view: Pick<RecipeView, "slug">) =>
  `${resolveSiteUrl()}/oppskrifter/${view.slug}`;

/** Båndet med avrundet tall, som på nettstedet: «god (ca. 72)», «foreløpig (ca. 60)» eller «ikke vurdert». */
function scoreText(view: RecipeView, dimension: (typeof DETAIL_DIMENSIONS)[number]): string {
  const state = scoreState(view.scores.find((score) => score.dimension === dimension));
  const value = displayedScoreValue(state);
  const band = state.bandLabel.toLowerCase();
  return value === null ? band : `${band} (ca. ${value})`;
}

/** Prisen for `servings` porsjoner. */
export function priceText(
  price: { low: number; high: number; complete: boolean } | null,
  servings = 1,
): string {
  const label =
    price &&
    priceEstimateLabel(
      {
        pricePerServingNok: price.low,
        priceRangeLowNok: price.low,
        priceRangeHighNok: price.high,
      },
      servings,
    );
  if (!label) return "ukjent";
  return price.complete ? label : `minst ${label} (noe mangler pris)`;
}

export function recipePrice(
  view: RecipeView,
  factor = 1,
): { low: number; high: number; complete: boolean } | null {
  const { pricePerServingNok: central, priceRangeLowNok, priceRangeHighNok } = view;
  if (central === undefined) return null;
  return {
    low: (priceRangeLowNok ?? central) * factor,
    high: (priceRangeHighNok ?? central) * factor,
    complete: view.priceComplete === true,
  };
}

function allergenSummary({ certain, varying, unknown }: RecipeAllergens) {
  return {
    contains: certain.map((allergen) => ALLERGEN_LABELS_NB[allergen]),
    ...(varying.length > 0 ? { varies: varying.map(({ text }) => text) } : {}),
    ...(unknown.length > 0 ? { unknownContentIn: unknown } : {}),
  };
}

function climateText(view: RecipeView, factor: number): string {
  const row = view.environmentRows?.find(({ unit }) => unit === "kg_co2e");
  if (row === undefined) return "ukjent";
  return `${row.partial ? "minst " : "ca. "}${formatEnvironmentValue(row.unit, row.amountPerServing * factor)}`;
}

/** Energien i én porsjon, `factor` ganger så stor som oppskriftens egen, så agenten ser om porsjonen er en middag eller et tilbehør. */
export function energyText(view: RecipeView, factor: number): string {
  if (view.energyPerServingKcal === null) return "ukjent";
  const estimate = view.energyPerServingKcalIsEstimate ? " (anslag)" : "";
  return `ca. ${fmtQty(view.energyPerServingKcal * factor)} kcal${estimate}`;
}

/** Det agenten trenger for å velge mellom retter. Tallene gjelder en porsjon `factor` ganger så stor som oppskriftens. */
export function recipeSummary(view: RecipeView, factor: number) {
  return {
    id: view.id,
    title: view.title,
    url: recipeUrl(view),
    servings: servingsLabel(view),
    energyPerServing: energyText(view, factor),
    totalTime: timeLabel(view) ?? "ukjent",
    activeTime: view.menuFacts?.time
      ? `${roundedRange(view.menuFacts.time.activeMinutes)} (anslått)`
      : "ukjent",
    difficulty: difficultyLabel(view) ?? "ukjent",
    diet: view.diet ?? view.dietCondition ?? "ikke merket",
    allergens: allergenSummary(view.allergens),
    scores: Object.fromEntries(
      DETAIL_DIMENSIONS.map((dimension) => [dimension, scoreText(view, dimension)]),
    ),
    pricePerServing: priceText(recipePrice(view, factor)),
    climatePerServing: climateText(view, factor),
  };
}

/**
 * «400 g fersk spinat», «smør til steking (regnet med ca. 9 g)» eller «420 g svarte bønner (hell av væsken; ca. 260 g
 * uten væske)», for valgt antall porsjoner og med samme mengder og ord som på nettsiden.
 */
export function ingredientLine(view: RecipeView, shown: ShownQuantities, index: number): string {
  const line = view.ingredients[index]!;
  const shownLine = shown.lines[index]!;
  const estimate = estimateText(line, shownLine.scale);
  const quantity = estimate === null ? measuredAmountText(line, shownLine) : undefined;
  const details = [
    shown.noteOf(index),
    estimate,
    countedWeightText(line, shownLine.scale),
    line.calculationNote && shown.lineText(index, line.calculationNote),
  ]
    .filter(Boolean)
    .join("; ");
  return [
    ...(quantity ? [quantity] : []),
    line.lineName,
    ...(details ? [`(${details})`] : []),
    ...(line.optional ? ["(valgfritt, kan sløyfes)"] : []),
  ].join(" ");
}

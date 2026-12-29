import {
  ALLERGEN_LABELS_NB,
  hasEstimatedQuantityNote,
  quantityText,
  type RecipeAllergens,
} from "@etisk-mat/domain";
import { DETAIL_DIMENSIONS, displayedScoreValue, scoreState } from "@etisk-mat/ui";
import { priceEstimateLabel } from "@/lib/format-price";
import { countedWeightText, fmtQty, formatEnvironmentValue } from "@/lib/format-quantity";
import { servingsLabel } from "@/lib/format-servings";
import type { RecipeIngredientView, RecipeView } from "@/lib/recipe-data";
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
): { low: number; high: number; complete: boolean } | null {
  const { pricePerServingNok: central, priceRangeLowNok, priceRangeHighNok } = view;
  if (central === undefined) return null;
  return {
    low: priceRangeLowNok ?? central,
    high: priceRangeHighNok ?? central,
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

function climateText(view: RecipeView): string {
  const row = view.environmentRows?.find(({ unit }) => unit === "kg_co2e");
  if (row === undefined) return "ukjent";
  return `${row.partial ? "minst " : "ca. "}${formatEnvironmentValue(row.unit, row.amountPerServing)}`;
}

/** Energien i én porsjon slik oppskriften er skrevet, så agenten ser om porsjonen er en middag eller et tilbehør. */
export function energyText(view: RecipeView): string {
  if (view.energyPerServingKcal === null) return "ukjent";
  const estimate = view.energyPerServingKcalIsEstimate ? " (anslag)" : "";
  return `ca. ${fmtQty(view.energyPerServingKcal)} kcal${estimate}`;
}

/** Det agenten trenger for å velge mellom retter. */
export function recipeSummary(view: RecipeView) {
  return {
    id: view.id,
    title: view.title,
    url: recipeUrl(view),
    servings: servingsLabel(view),
    energyPerServing: energyText(view),
    totalMinutes: view.totalTimeMinutes ?? "ukjent",
    diet: view.diet ?? view.dietCondition ?? "ikke merket",
    allergens: allergenSummary(view.allergens),
    scores: Object.fromEntries(
      DETAIL_DIMENSIONS.map((dimension) => [dimension, scoreText(view, dimension)]),
    ),
    pricePerServing: priceText(recipePrice(view)),
    climatePerServing: climateText(view),
  };
}

/**
 * «400 g Spinat (fersk)» eller «420 g Svarte bønner (1 boks, hell av væsken; ca. 260 g uten væske)», skalert til
 * antall porsjoner og med samme ord som på nettsiden.
 */
export function ingredientLine(line: RecipeIngredientView, scale: number): string {
  const quantity =
    line.displayQuantity === undefined
      ? null
      : `${hasEstimatedQuantityNote(line) ? "ca. " : ""}${quantityText(
          line.displayQuantity * scale,
          line.displayQuantityMin === undefined ? undefined : line.displayQuantityMin * scale,
          fmtQty,
        )} ${line.countedUnit ?? line.displayUnit ?? ""}`.trim();
  const details = [line.note, countedWeightText(line, scale)].filter(Boolean).join("; ");
  return [
    ...(quantity === null ? [] : [quantity]),
    line.lineName ?? line.name,
    ...(details ? [`(${details})`] : []),
    ...(line.optional ? ["(kan sløyfes)"] : []),
  ].join(" ");
}

import { createHash } from "node:crypto";
import type { MealAddition } from "@etisk-mat/domain";
import { z } from "zod";
import type { RecipeView } from "@/lib/recipe-data";

/* Retten slik den var da den ble laget. Historikken skal ikke endre seg når oppskriften, prisen eller formlene gjør
   det, og dette kan ikke gjenskapes i ettertid. */

export interface RecipeSnapshot {
  fingerprint: string;
  recipeId: string;
  content: Record<string, unknown>;
}

/** Det som er regnet ut av ingrediensene. */
const calculated = (view: RecipeView) => ({
  ingredients: view.ingredientContributions,
  allergens: view.allergens,
  diet: view.diet,
  nutritionRows: view.nutritionRows,
  nutritionComplete: view.nutritionComplete,
  environmentRows: view.environmentRows,
  environmentComplete: view.environmentComplete,
  pricePerServingNok: view.pricePerServingNok,
  comparablePriceNok: view.comparablePriceNok,
  priceRangeLowNok: view.priceRangeLowNok,
  priceRangeHighNok: view.priceRangeHighNok,
  priceComplete: view.priceComplete,
  scores: view.scores.map(({ dimension, value, confidence, formulaVersion, dataVersion }) => ({
    dimension,
    value,
    confidence,
    formulaVersion,
    dataVersion,
  })),
});

/**
 * Samme innhold gir samme fingeravtrykk, så en rett lagres bare én gang per versjon. `meal` er retten og tilbehøret den ble
 * laget med.
 */
export function recipeSnapshot(
  view: RecipeView,
  meal?: { additions: readonly MealAddition[]; view: RecipeView },
): RecipeSnapshot {
  const content = {
    id: view.id,
    slug: view.slug,
    title: view.title,
    servings: view.servings,
    totalTimeMinutes: view.totalTimeMinutes,
    menuFacts: view.menuFacts,
    categories: view.categories,
    ...calculated(view),
    ...(meal
      ? {
          meal: {
            sides: meal.additions.map(({ side, grams }) => ({ side, grams })),
            ...calculated(meal.view),
          },
        }
      : {}),
  };
  return {
    fingerprint: createHash("sha256").update(JSON.stringify(content)).digest("hex"),
    recipeId: view.id,
    content,
  };
}

const Calculated = z.object({
  pricePerServingNok: z.number().nullish(),
  /** Mangler i det som ble lagret før 02.01.2027, og når en vare mangler pris. */
  comparablePriceNok: z.number().nullish(),
  priceComplete: z.boolean().nullish(),
  environmentRows: z
    .array(z.object({ unit: z.string(), amountPerServing: z.number(), partial: z.boolean() }))
    .nullish(),
});

/** Feltene `snapshotFigures` leser. Resten av innholdet er stort og hentes ikke. */
const FIGURES = Object.keys(Calculated.shape);
export const FIGURE_COLUMNS = [
  "fingerprint",
  "recipe_id",
  "servings:content->servings",
  "sides:content->meal->sides",
  ...FIGURES.flatMap((name) => [`${name}:content->${name}`, `meal_${name}:content->meal->${name}`]),
].join();

const FigureRow = z
  .looseObject({
    fingerprint: z.string(),
    recipe_id: z.string(),
    servings: z.number().nullish(),
    sides: z.unknown(),
  })
  .transform(({ fingerprint, recipe_id, servings, sides, ...row }) => {
    // Ble retten laget med tilbehør, gjelder tallene hele måltidet.
    const prefix = sides ? "meal_" : "";
    const values = Calculated.parse(
      Object.fromEntries(FIGURES.map((name) => [name, row[`${prefix}${name}`]])),
    );
    const climate = values.environmentRows?.find(({ unit }) => unit === "kg_co2e");
    return {
      fingerprint,
      recipeId: recipe_id,
      servings: servings ?? null,
      priceNokPerServing:
        values.comparablePriceNok ??
        (values.priceComplete ? (values.pricePerServingNok ?? null) : null),
      climateKgPerServing: climate && !climate.partial ? climate.amountPerServing : null,
    };
  });

/** Porsjonstallet, prisen og klimaet til en lagret rett. Null når noe mangler, så en delsum aldri ser ut som hele. */
export type SnapshotFigures = z.infer<typeof FigureRow>;
export const snapshotFigures = (row: unknown): SnapshotFigures => FigureRow.parse(row);

import {
  MEAL_SIDES,
  neededSides,
  standardSides,
  type MealSideId,
  type ServedWith,
  type SidesKcal,
} from "@etisk-mat/domain";
import { CaloriesTable } from "./caloriesTable";
import tableJson from "./fixtures/matvaretabellen-meal-sides.json";

/**
 * Energien i det en rett vanligvis spises med (ADR 20270101-h4x4). Matvarene og mengdene velges i `MEAL_SIDES`, og tallene
 * leses av tabellen, som lages av `acquire-calories` og aldri redigeres for hånd.
 */
export const mealSideTable: CaloriesTable = CaloriesTable.parse(tableJson);

const kcalPer100g = (side: MealSideId): number => {
  const food = mealSideTable.foods[MEAL_SIDES[side].foodId];
  if (food === undefined) throw new Error(`Kjør acquire-calories: energien i «${side}» mangler.`);
  return food.calories.quantity;
};

const kcalOf = (sides: readonly ServedWith[]): number =>
  sides.reduce(
    (sum, { side, grams = MEAL_SIDES[side].grams }) => sum + (grams / 100) * kcalPer100g(side),
    0,
  );

/** Energien per person i standardtilbehøret. Alternativene er bytter, ikke noe i tillegg. 0 når den ikke spises med noe. */
export const servedWithKcal = (servedWith?: readonly ServedWith[]): SidesKcal => ({
  needed: kcalOf(neededSides(servedWith)),
  all: kcalOf(standardSides(servedWith)),
});

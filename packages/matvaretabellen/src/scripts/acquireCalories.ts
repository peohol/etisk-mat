/**
 * Henter kaloriene for matvarene vi regner med uten å ha dem i en oppskrift, fra det godkjente Matvaretabellen-API-et: tørr
 * og kokt ris og pasta (`cookedForm.ts`), og det rettene spises med (`mealSides.ts`). Kjøres på nytt når en matvare legges
 * til, eller når Matvaretabellen oppdateres (årlig, i januar):
 *
 *   pnpm --filter @etisk-mat/matvaretabellen acquire-calories [cooked-form | meal-sides]
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MEAL_SIDES } from "@etisk-mat/domain";
import { fetchFoodsCatalogue } from "../api";
import { buildCaloriesTable } from "../caloriesTable";
import { COOKED_FORM_FOOD_IDS } from "../cookedForm";

const TABLES: Record<string, readonly string[]> = {
  "cooked-form": COOKED_FORM_FOOD_IDS,
  "meal-sides": Object.values(MEAL_SIDES).map(({ foodId }) => foodId),
};
const only = process.argv.slice(2).find((arg) => arg !== "--");
if (only !== undefined && !(only in TABLES)) throw new Error(`Ukjent tabell «${only}».`);

const foods = await fetchFoodsCatalogue();
const retrievedAt = new Date().toISOString();
for (const [name, foodIds] of Object.entries(TABLES)) {
  if (only !== undefined && name !== only) continue;
  const table = buildCaloriesTable(foods, retrievedAt, foodIds);
  writeFileSync(
    fileURLToPath(new URL(`../fixtures/matvaretabellen-${name}.json`, import.meta.url)),
    `${JSON.stringify(table, null, 2)}\n`,
    "utf8",
  );
  console.log(`${name}: skrev ${Object.keys(table.foods).length} matvarer.`);
}

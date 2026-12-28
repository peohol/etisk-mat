/**
 * Henter kaloriene for matvarene i `DRY_AND_COOKED_FOODS` fra det godkjente Matvaretabellen-API-et og skriver
 * tabellen `cookedForm.ts` leser. Kjøres på nytt når et par legges til, eller når Matvaretabellen oppdateres
 * (årlig, i januar):
 *
 *   pnpm --filter @etisk-mat/matvaretabellen acquire-cooked-form
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fetchFoodsCatalogue } from "../api";
import { buildCookedFormTable } from "../cookedForm";

const PATH = fileURLToPath(
  new URL("../fixtures/matvaretabellen-cooked-form.json", import.meta.url),
);

const table = buildCookedFormTable(await fetchFoodsCatalogue(), new Date().toISOString());
writeFileSync(PATH, `${JSON.stringify(table, null, 2)}\n`, "utf8");
console.log(`Skrev ${Object.keys(table.foods).length} matvarer.`);

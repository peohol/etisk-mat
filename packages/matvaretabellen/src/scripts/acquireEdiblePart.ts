/**
 * Henter spiselig andel (`ediblePart`) for alle matvarer fra det godkjente Matvaretabellen-API-et og
 * skriver tabellen `ediblePart.ts` leser. Rører ikke næringstallene. Kjøres på nytt når Matvaretabellen
 * oppdateres (årlig, i januar):
 *
 *   pnpm --filter @etisk-mat/matvaretabellen acquire-edible-part
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fetchFoodsCatalogue, fetchSourceCodes } from "../api";
import { buildEdiblePartTable } from "../ediblePart";

const PATH = fileURLToPath(
  new URL("../fixtures/matvaretabellen-edible-part.json", import.meta.url),
);

const [foods, sources] = await Promise.all([fetchFoodsCatalogue(), fetchSourceCodes()]);
const table = buildEdiblePartTable(foods, sources, new Date().toISOString());
writeFileSync(PATH, `${JSON.stringify(table, null, 2)}\n`, "utf8");
console.log(
  `Skrev ${Object.keys(table.foods).length} matvarer; ${table._meta.foodsWithoutValue.length} uten andel.`,
);

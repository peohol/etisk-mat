/**
 * Henter kalorier og sporstoffer for matvarene i `COMPOSITE_FOODS` fra det godkjente Matvaretabellen-API-et og
 * skriver tabellen `animalShare.ts` leser. Kjøres på nytt når en vare legges til, eller når Matvaretabellen
 * oppdateres (årlig, i januar):
 *
 *   pnpm --filter @etisk-mat/matvaretabellen acquire-animal-share
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fetchFoodsCatalogue } from "../api";
import { buildAnimalShareTable } from "../animalShare";

const PATH = fileURLToPath(
  new URL("../fixtures/matvaretabellen-animal-share.json", import.meta.url),
);

const table = buildAnimalShareTable(await fetchFoodsCatalogue(), new Date().toISOString());
writeFileSync(PATH, `${JSON.stringify(table, null, 2)}\n`, "utf8");
console.log(`Skrev ${Object.keys(table.foods).length} matvarer.`);

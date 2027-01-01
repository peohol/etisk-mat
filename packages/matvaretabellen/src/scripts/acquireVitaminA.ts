/**
 * Henter vitamin A i RE for alle matvarene i det godkjente Matvaretabellen-API-et og skriver tabellen
 * `vitaminARe.ts` leser. Kjøres på nytt når Matvaretabellen oppdateres (årlig, i januar):
 *
 *   pnpm --filter @etisk-mat/matvaretabellen acquire-vitamin-a
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fetchFoodsCatalogue } from "../api";
import { buildVitaminATable } from "../vitaminARe";

const PATH = fileURLToPath(
  new URL("../fixtures/matvaretabellen-vitamin-a-re.json", import.meta.url),
);

const table = buildVitaminATable(await fetchFoodsCatalogue(), new Date().toISOString());
// Én matvare per linje, så en oppdatering er lett å se over.
const foods = Object.entries(table.foods).map(
  ([id, value]) => `    ${JSON.stringify(id)}: ${JSON.stringify(value).replace(",", ", ")}`,
);
const meta = JSON.stringify(table._meta, null, 2).replace(/\n/g, "\n  ");
writeFileSync(PATH, `{\n  "_meta": ${meta},\n  "foods": {\n${foods.join(",\n")}\n  }\n}\n`, "utf8");
console.log(`Skrev ${foods.length} matvarer.`);

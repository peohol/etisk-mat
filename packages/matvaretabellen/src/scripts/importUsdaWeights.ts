/**
 * Lager `fixtures/usda-sr-legacy-weights.json` fra den samme CSV-pakken som `import-usda`. Ingen nettverkskall:
 *
 *   pnpm --filter @etisk-mat/matvaretabellen import-usda-weights <mappe med CSV-filene> <navnet på zip-fila>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildUsdaWeights } from "../usda/importUsda";
import { USDA_WEIGHT_FOOD_IDS } from "../usda/usdaWeightFoods";

const OUT = fileURLToPath(new URL("../fixtures/usda-sr-legacy-weights.json", import.meta.url));

const [folder, sourceFile] = process.argv.slice(2);
if (!folder || !sourceFile) {
  throw new Error("Oppgi mappa med CSV-filene og navnet på zip-fila de kom fra.");
}
const read = (name: string) => readFileSync(join(resolve(folder), name), "utf8");
const dataset = buildUsdaWeights(
  { "food.csv": read("food.csv"), "food_portion.csv": read("food_portion.csv") },
  USDA_WEIGHT_FOOD_IDS,
  { sourceFile: basename(sourceFile), retrievedAt: new Date().toISOString() },
);
writeFileSync(OUT, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
console.log(`Skrev vekter for ${dataset.foods.length} matvarer.`);

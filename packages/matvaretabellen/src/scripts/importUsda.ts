/**
 * Lager `fixtures/usda-sr-legacy.json` fra den utpakkede CSV-pakken for SR Legacy (april 2018), som lastes ned
 * fra https://fdc.nal.usda.gov/download-datasets. Skriptet gjør ingen nettverkskall:
 *
 *   pnpm --filter @etisk-mat/matvaretabellen import-usda <mappe med CSV-filene> <navnet på zip-fila>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildUsdaDataset,
  formatUsdaDataset,
  USDA_FILES,
  type UsdaFiles,
} from "../usda/importUsda";

const OUT = fileURLToPath(new URL("../fixtures/usda-sr-legacy.json", import.meta.url));

const [folder, sourceFile] = process.argv.slice(2);
if (!folder || !sourceFile) {
  throw new Error("Oppgi mappa med CSV-filene og navnet på zip-fila de kom fra.");
}
const files = Object.fromEntries(
  USDA_FILES.map((name) => [name, readFileSync(join(resolve(folder), name), "utf8")]),
) as UsdaFiles;
const dataset = buildUsdaDataset(files, {
  sourceFile: basename(sourceFile),
  retrievedAt: new Date().toISOString(),
});
writeFileSync(OUT, formatUsdaDataset(dataset), "utf8");
console.log(`Skrev ${dataset.foods.length} matvarer. Utelatt:`, dataset._meta.omitted);

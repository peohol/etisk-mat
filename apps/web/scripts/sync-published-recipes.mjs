// Genererer apps/web/src/data/published-recipes.generated.json fra den fil-baserte pipeline-køen
// (data/pipeline/). De PUBLISERTE oppskriftene + ingrediens-utkastene bakes inn som et bundlet
// JSON-modul, slik at web-appen kan vise dem på ALLE ruter (også dynamiske) uten å lese filsystemet i
// runtime – det fungerer ikke i Vercels serverless-funksjoner (ADR 0071-oppfølging).
//
// Kjør etter at en oppskrift er publisert: `pnpm --filter @etisk-mat/web sync:recipes` (eller
// `pnpm sync:recipes` fra repo-roten), og commit den genererte fila.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.join(webRoot, "..", "..");
const pipelineDir = path.join(repoRoot, "data", "pipeline");

function readJsonDir(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      try {
        return JSON.parse(readFileSync(path.join(dir, name), "utf8"));
      } catch {
        return undefined;
      }
    })
    .filter((value) => value !== undefined);
}

const recipes = [];
for (const raw of readJsonDir(path.join(pipelineDir, "recipes"))) {
  const recipe = raw && typeof raw === "object" ? raw.recipe : undefined;
  if (recipe && recipe.status === "published") recipes.push(recipe);
}
const ingredientDrafts = readJsonDir(path.join(pipelineDir, "ingredients"));

const outFile = path.join(webRoot, "src", "data", "published-recipes.generated.json");
writeFileSync(outFile, `${JSON.stringify({ recipes, ingredientDrafts }, null, 2)}\n`, "utf8");
console.log(
  `Skrev ${recipes.length} publiserte oppskrifter + ${ingredientDrafts.length} ingrediens-utkast til ${path.relative(repoRoot, outFile)}`,
);

// Genererer apps/web/src/data/agent-substitution-suggestions.generated.json fra de committede
// agent-substitusjonsforslagene i data/pipeline/agent/substitutions/<key>/ (ADR 0124/0140, spor A).
//
// Agent-håndtrykket (`pnpm agent substitutions start/submit`) skriver et validert forslag som
// suggestions.json + kjøringen (run.json) + hvilken oppskrift det gjelder (meta.json). Dette skriptet
// baker dem inn som et JSON-modul slik at admin-review-UI-et kan vise og GODKJENNE dem på alle ruter
// uten å lese filsystemet i runtime (fungerer ikke i Vercels serverless-funksjoner – samme grunn som
// published-recipes-bundlet).
//
// Kjør etter at en Routine har svart på et substitusjonsforslag:
//   `pnpm --filter @etisk-mat/web sync:substitution-suggestions` (eller `pnpm sync:substitution-suggestions`),
// og commit den genererte fila. Kun VALIDERTE forslag (kjøringen lyktes) bakes inn.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.join(webRoot, "..", "..");
const suggestionsDir = path.join(repoRoot, "data", "pipeline", "agent", "substitutions");

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

const entries = [];
if (existsSync(suggestionsDir)) {
  for (const key of readdirSync(suggestionsDir).sort()) {
    const dir = path.join(suggestionsDir, key);
    const result = readJson(path.join(dir, "suggestions.json"));
    const run = readJson(path.join(dir, "run.json"));
    const meta = readJson(path.join(dir, "meta.json"));
    const context = readJson(path.join(dir, "context.json"));
    // Kun et VALIDERT forslag (kjøringen lyktes) med en kjent oppskrift kan godkjennes – ellers hopp.
    const suggestions = result && Array.isArray(result.suggestions) ? result.suggestions : undefined;
    const recipeId = meta && typeof meta.recipeId === "string" ? meta.recipeId : undefined;
    const provenanceRunId = run && typeof run.id === "string" ? run.id : undefined;
    const succeeded = run && run.status === "succeeded";
    if (!suggestions || suggestions.length === 0 || !recipeId || !provenanceRunId || !succeeded) {
      continue;
    }
    entries.push({
      key,
      recipeId,
      recipeTitle: context && typeof context.recipeTitle === "string" ? context.recipeTitle : key,
      provenanceRunId,
      suggestions,
    });
  }
}

const outFile = path.join(webRoot, "src", "data", "agent-substitution-suggestions.generated.json");
writeFileSync(outFile, `${JSON.stringify({ entries }, null, 2)}\n`, "utf8");
console.log(
  `Skrev ${entries.length} agent-substitusjonsforslag til ${path.relative(repoRoot, outFile)}`,
);

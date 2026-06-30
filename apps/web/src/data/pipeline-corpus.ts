// Node-only filsystem-loader for det PUBLISERTE oppskrifts-korpuset (ADR 0143).
//
// Etter at det innebakte bundlet (`published-recipes.generated.json`) er pensjonert, leser web-appen de
// publiserte oppskriftene LIVE fra Supabase (ADR 0141/0142). Denne loaderen er DEGRADERINGS-/
// TEST-fallbacken: den leser oppskriftene fra den fil-baserte pipeline-køen (`data/pipeline/`) når
// Supabase ikke er konfigurert eller feiler (lokal dev / CI / tester – og prod hvis Supabase er nede).
// `data/pipeline/**` tracer inn i serverless-funksjonene på Vercel (ADR 0059, `outputFileTracingIncludes`
// i `next.config.mjs`, PR #166) slik admin-køen leses i runtime, så loaderen finner korpuset også i prod
// og serverer det build-tids-snapshotet som fallback – samme resiliens som det gamle bundlets fallback,
// men uten å sende den separate 10k-linjers JSON-fila. Den må likevel ALDRI kalles ved prod-MODUL-INIT
// (derfor er den synkrone referansedataen committet JSON, ikke filsystem); den kalles kun ved
// forespørselstid inne i `loadPublishedPipelineData`.
//
// Joinen (recipes + steps + published-filter) speiler den tidligere `sync-published-recipes.mjs`-logikken
// nøyaktig, slik at fallback-/test-oppskriftene er identiske med det gamle bundlet (pinnede test-verdier
// er uendret). Kun filsystem-I/O (ingen nettverk); `node:fs`/`node:path` eksternaliseres i server-bunten.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Recipe } from "@etisk-mat/domain";

/**
 * Finner `data/pipeline`-katalogen ved å gå oppover fra modulens egen plassering OG fra `process.cwd()`,
 * til vi finner en stamfar med `data/pipeline/recipes`. Robust på tvers av cwd (vitest, `pnpm dev`,
 * turbo, og det traced serverless-oppsettet i prod – jf. `findPipelineDir` i `pipeline-admin.ts`).
 * Returnerer `undefined` bare når katalogen ikke finnes i det hele tatt – da gir loaderen tom liste.
 */
function findPipelineDir(): string | undefined {
  const starts: string[] = [];
  try {
    starts.push(path.dirname(fileURLToPath(import.meta.url)));
  } catch {
    // import.meta.url ikke tilgjengelig (ikke ESM-kontekst) – fall tilbake til cwd under.
  }
  starts.push(process.cwd());
  for (const start of starts) {
    let dir = start;
    for (let depth = 0; depth < 10; depth += 1) {
      if (existsSync(path.join(dir, "data", "pipeline", "recipes"))) {
        return path.join(dir, "data", "pipeline");
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return undefined;
}

function readJsonDir(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .flatMap((name) => {
      try {
        return [JSON.parse(readFileSync(path.join(dir, name), "utf8"))];
      } catch {
        return [];
      }
    });
}

let cached: Recipe[] | undefined;

/**
 * Leser de PUBLISERTE oppskriftene fra pipeline-køen på disk, med strukturerte steg joinet inn (ADR 0104)
 * og validert mot domeneskjemaet `Recipe` (CLAUDE.md-prinsipp 3). Memoisert. Returnerer tom liste når
 * `data/pipeline/` ikke finnes (prod) eller ingen publisert oppskrift finnes.
 */
export function loadFallbackRecipes(): Recipe[] {
  if (cached) return cached;
  const pipelineDir = findPipelineDir();
  if (pipelineDir === undefined) {
    // Ikke memoiser: hvis katalogen ikke ble funnet på et tidlig kall (f.eks. en cold-start-race før
    // de traced filene er på plass), ville `cached = []` frosset en tom liste for hele instans-levetiden
    // (`[]` er truthy). Returner tomt UTEN å cache, så et senere kall kan prøve på nytt.
    return [];
  }

  // Strukturerte steg per kandidat (ADR 0104): nyere oppskrifter bærer `structuredSteps` direkte; for
  // eldre joiner vi dem inn her, slik visningen + matlagingsmodus viser faser/utstyr per steg.
  const stepsByCandidateId = new Map<string, unknown>();
  for (const raw of readJsonDir(path.join(pipelineDir, "steps"))) {
    if (raw === null || typeof raw !== "object") continue;
    const entry = raw as { candidateId?: unknown; result?: { steps?: unknown } };
    if (typeof entry.candidateId === "string" && Array.isArray(entry.result?.steps)) {
      stepsByCandidateId.set(entry.candidateId, entry.result.steps);
    }
  }

  const recipes: Recipe[] = [];
  for (const raw of readJsonDir(path.join(pipelineDir, "recipes"))) {
    if (raw === null || typeof raw !== "object" || !("recipe" in raw)) continue;
    const envelope = raw as { recipe: Record<string, unknown>; candidateId?: unknown };
    const recipe = { ...envelope.recipe };
    if (
      recipe.structuredSteps === undefined &&
      typeof envelope.candidateId === "string" &&
      stepsByCandidateId.has(envelope.candidateId)
    ) {
      recipe.structuredSteps = stepsByCandidateId.get(envelope.candidateId);
    }
    const parsed = Recipe.safeParse(recipe);
    if (parsed.success && parsed.data.status === "published") recipes.push(parsed.data);
  }

  cached = recipes;
  return cached;
}

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  Recipe,
  RecipeCandidate,
  RecipeEvidenceGatheringResult,
  type Ingredient,
} from "@etisk-mat/domain";

/**
 * Leser den fil-baserte pipeline-køen (`data/pipeline/`, ADR 0053) på BYGGETIDSPUNKTET, slik at
 * admin-dashbordet (read-only, ADR 0059) kan vise innboks-/prosesserings-status og ingrediens-
 * reviewkøen i selve appen – uten at admin må inn i GitHub. Skrive-/handlings-pathen (godkjenn
 * match, rediger oppskrift) er bevisst IKKE her ennå: det krever et skrivbart lager (se TODO og
 * ADR 0059), siden Vercels filsystem er read-only i runtime.
 *
 * Robust mot manglende katalog (tom tilstand) – appen skal aldri krasje på dette.
 */

/** Finner repo-rotens `data/pipeline` ved å gå oppover fra arbeidskatalogen. */
function findPipelineDir(): string | undefined {
  let dir = process.cwd();
  for (let i = 0; i < 8; i += 1) {
    const candidate = path.join(dir, "data", "pipeline");
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

function readJsonFiles(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      try {
        return JSON.parse(readFileSync(path.join(dir, name), "utf8")) as unknown;
      } catch {
        return undefined;
      }
    })
    .filter((value): value is unknown => value !== undefined);
}

export interface PipelineCandidateView {
  id: string;
  status: string;
  sourceUrl: string;
  sourceTitle?: string;
  recipeId?: string;
  lastError?: string;
  /** Bevisdekning når bevis-steget er kjørt (ADR 0057). */
  coverage?: { covered: number; total: number; gaps: string[] };
}

/** Ingrediens-utkast opprettet av pipelinen (create_new), som kan trenge menneskelig review. */
export interface PipelineIngredientDraftView {
  id: string;
  canonicalName: string;
  category: string;
  /** Kanoniseringsforbehold (reviewFlags lagt i description, ADR 0056). */
  note?: string;
}

export interface PipelineAdminData {
  available: boolean;
  candidates: PipelineCandidateView[];
  ingredientDrafts: PipelineIngredientDraftView[];
}

const NEXT_ACTION: Record<string, string> = {
  prefiltered: "venter på ekstraksjon",
  extracted: "venter på standardisering",
  standardized: "venter på parsing",
  parsed: "venter på dedup",
  deduped: "venter på kanonisering",
  canonicalized: "venter på bevisinnsamling",
  evidence_gathered: "venter på skåring",
  needs_review: "venter på manuell vurdering",
  rejected: "forkastet",
  published: "publisert",
};

export function statusNextAction(status: string): string {
  return NEXT_ACTION[status] ?? "–";
}

/** Bygger admin-visningsdata fra pipeline-køen. Leses ved bygg (force-static i siden). */
export function loadPipelineAdminData(): PipelineAdminData {
  const baseDir = findPipelineDir();
  if (!baseDir) {
    return { available: false, candidates: [], ingredientDrafts: [] };
  }

  const evidenceByRecipe = new Map<string, RecipeEvidenceGatheringResult>();
  for (const raw of readJsonFiles(path.join(baseDir, "evidence"))) {
    const parsed = RecipeEvidenceGatheringResult.safeParse(raw);
    if (parsed.success) evidenceByRecipe.set(parsed.data.recipeId, parsed.data);
  }

  const candidates: PipelineCandidateView[] = [];
  for (const raw of readJsonFiles(path.join(baseDir, "candidates"))) {
    const parsed = RecipeCandidate.safeParse(raw);
    if (!parsed.success) continue;
    const candidate = parsed.data;
    const report = candidate.recipeId ? evidenceByRecipe.get(candidate.recipeId) : undefined;
    candidates.push({
      id: candidate.id,
      status: candidate.status,
      sourceUrl: candidate.sourceUrl,
      ...(candidate.sourceTitle ? { sourceTitle: candidate.sourceTitle } : {}),
      ...(candidate.recipeId ? { recipeId: candidate.recipeId } : {}),
      ...(candidate.lastError ? { lastError: candidate.lastError } : {}),
      ...(report
        ? {
            coverage: {
              covered: report.coveredCount,
              total: report.coverage.length,
              gaps: report.coverage.filter((c) => !c.covered).map((c) => c.ingredientName),
            },
          }
        : {}),
    });
  }

  const ingredientDrafts: PipelineIngredientDraftView[] = [];
  for (const raw of readJsonFiles(path.join(baseDir, "ingredients"))) {
    const value = raw as Partial<Ingredient>;
    if (typeof value.id !== "string" || typeof value.canonicalName !== "string") continue;
    ingredientDrafts.push({
      id: value.id,
      canonicalName: value.canonicalName,
      category: typeof value.category === "string" ? value.category : "annet",
      ...(typeof value.description === "string" ? { note: value.description } : {}),
    });
  }

  return { available: true, candidates, ingredientDrafts };
}

/** Validerer (og dropper) – brukt av test for å bekrefte at Recipe-utkast kan leses. */
export function tryParseRecipe(raw: unknown): Recipe | undefined {
  const parsed = Recipe.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

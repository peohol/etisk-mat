import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { RecipeCandidate, RecipeEvidenceGatheringResult, type Ingredient } from "@etisk-mat/domain";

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
export function findPipelineDir(): string | undefined {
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

/**
 * Trygt fil-navnsegment for pipeline-artefakter? Avviser sti-separatorer/null-byte, så en `candidateId`
 * (rutenavn e.l.) IKKE kan bygge en sti utenfor artefaktmappa. Next matcher riktignok `[candidateId]`
 * som ett segment uten «/», men lesere kalles også fra andre steder – defensivt segment-vern uansett.
 */
export function isSafePipelineSegment(value: string): boolean {
  return value.length > 0 && !/[/\\\0]/.test(value);
}

/** Leser én JSON-fil trygt; returnerer `undefined` ved manglende fil eller ugyldig JSON. */
export function readJsonFile(file: string): unknown {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as unknown;
  } catch {
    return undefined;
  }
}

export function readJsonFiles(dir: string): { name: string; value: unknown }[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      try {
        return { name, value: JSON.parse(readFileSync(path.join(dir, name), "utf8")) as unknown };
      } catch {
        return undefined;
      }
    })
    .filter((entry): entry is { name: string; value: unknown } => entry !== undefined);
}

export interface PipelineCandidateView {
  id: string;
  status: string;
  /** Når oppskriften fikk statusen. */
  statusChangedAt?: string;
  /** Når kildeteksten ble hentet på nytt, og når kilden sist ble sjekket (ADR 20261226-n31x). */
  sourceRefetchedAt?: string;
  /** Når en ferdig oppskrift sist ble satt tilbake for å kjøres på nytt (#794). */
  reworkStartedAt?: string;
  sourceCheckedAt?: string;
  sourceUrl: string;
  sourceTitle?: string;
  /** Innsendingen fra admin kandidaten kom fra. */
  submissionId?: string;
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

/** Ubehandlet innboks-element (ennå ikke startet med `pnpm pipeline start`). */
export interface PipelineInboxView {
  fileName: string;
  sourceUrl: string;
  sourceRecordId: string;
  sourceTitle?: string;
}

export interface PipelineAdminData {
  available: boolean;
  inbox: PipelineInboxView[];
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
  // Parkert: holdt tilbake fordi retten mangler nok ingrediensdata til en skår (ADR 0093).
  blocked_on_ingredients: "venter på at du fyller inn ingrediensdata",
  needs_review: "venter på manuell vurdering",
  rejected: "forkastet",
  published: "publisert",
};

export function statusNextAction(status: string): string {
  return NEXT_ACTION[status] ?? "–";
}

/**
 * Bygger admin-visningsdata fra pipeline-køen. Leses ved bygg (force-static i siden).
 * `baseDir` kan overstyres i test (peker på en temp-katalog) – ellers søkes repo-rotens
 * `data/pipeline` opp fra arbeidskatalogen.
 */
export function loadPipelineAdminData(baseDir = findPipelineDir()): PipelineAdminData {
  if (!baseDir || !existsSync(baseDir)) {
    return { available: false, inbox: [], candidates: [], ingredientDrafts: [] };
  }

  // Ubehandlede innboks-elementer (ennå ikke startet) – ellers ville dashbordet vist «0
  // kandidater» selv om innboksarbeid venter (Codex-review, PR #153).
  const inbox: PipelineInboxView[] = [];
  for (const { name, value } of readJsonFiles(path.join(baseDir, "inbox"))) {
    if (typeof value !== "object" || value === null) continue;
    const item = value as Record<string, unknown>;
    if (typeof item.sourceUrl !== "string" || typeof item.sourceRecordId !== "string") continue;
    inbox.push({
      fileName: name,
      sourceUrl: item.sourceUrl,
      sourceRecordId: item.sourceRecordId,
      ...(typeof item.sourceTitle === "string" ? { sourceTitle: item.sourceTitle } : {}),
    });
  }

  const evidenceByRecipe = new Map<string, RecipeEvidenceGatheringResult>();
  for (const { value } of readJsonFiles(path.join(baseDir, "evidence"))) {
    const parsed = RecipeEvidenceGatheringResult.safeParse(value);
    if (parsed.success) evidenceByRecipe.set(parsed.data.recipeId, parsed.data);
  }

  const candidates: PipelineCandidateView[] = [];
  for (const { value } of readJsonFiles(path.join(baseDir, "candidates"))) {
    const parsed = RecipeCandidate.safeParse(value);
    if (!parsed.success) continue;
    const candidate = parsed.data;
    const report = candidate.recipeId ? evidenceByRecipe.get(candidate.recipeId) : undefined;
    candidates.push({
      id: candidate.id,
      status: candidate.status,
      statusChangedAt: candidate.statusChangedAt,
      ...(candidate.sourceRefetchedAt ? { sourceRefetchedAt: candidate.sourceRefetchedAt } : {}),
      ...(candidate.reworkStartedAt ? { reworkStartedAt: candidate.reworkStartedAt } : {}),
      ...(candidate.sourceCheckedAt ? { sourceCheckedAt: candidate.sourceCheckedAt } : {}),
      sourceUrl: candidate.sourceUrl,
      ...(candidate.sourceTitle ? { sourceTitle: candidate.sourceTitle } : {}),
      ...(candidate.submissionId ? { submissionId: candidate.submissionId } : {}),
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
  for (const { value: raw } of readJsonFiles(path.join(baseDir, "ingredients"))) {
    const value = raw as Partial<Ingredient>;
    if (typeof value.id !== "string" || typeof value.canonicalName !== "string") continue;
    ingredientDrafts.push({
      id: value.id,
      canonicalName: value.canonicalName,
      category: typeof value.category === "string" ? value.category : "annet",
      ...(typeof value.description === "string" ? { note: value.description } : {}),
    });
  }

  return { available: true, inbox, candidates, ingredientDrafts };
}

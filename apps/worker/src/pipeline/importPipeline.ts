import {
  RecipeCandidate,
  RejectedCandidate,
  canTransitionCandidate,
  normalizeSourceUrlKey,
  normalizeTitleKey,
  type ExtractedRecipe,
  type ProvenanceRun,
  type Recipe,
  type RecipeCandidateStatus,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import type { RecipeDedupExistingRecipe } from "@etisk-mat/prompts";
import type { ModelClient } from "@etisk-mat/agents";
import { dedupRecipe } from "../workflows/dedupRecipe";
import { extractRecipe } from "../workflows/extractRecipe";
import { standardizeRecipe } from "../workflows/standardizeRecipe";

/**
 * Import-halvdelen av kandidat-orkestratoren (ADR 0052): fetched → prefiltered → extracted →
 * standardized → parsed → deduped, med forkastningsgrenene fra statusmaskinen.
 *
 * LAGRINGSUAVHENGIG (samme mønster som persistMatvaretabellenImport): alle oppslag/skriv går
 * gjennom injiserte porter (in-memory i test, Supabase senere), og modellen kjøres via en
 * injisert `ModelClient`. Statusmaskinen håndheves med `canTransitionCandidate` ved HVER
 * overgang. Et steg som feiler (failed/needs_review fra `runAgent`) stopper kandidaten i
 * gjeldende status med `lastError` – aldri delvis fremdrift.
 *
 * Merk (v1): parsing-steget utføres av standardiseringsagenten (prompten fyller parser-feltene),
 * så overgangen standardized → parsed skjer uten egen modellkjøring. Vurderingshalvdelen
 * (canonicalized → … → published) kommer i neste byggesteg.
 */

/** Port for å lagre kandidatens tilstand (upsert på id). */
export interface CandidateStorePort {
  save(candidate: RecipeCandidate): Promise<void>;
}

/** Port mot forkastningsarkivet (ADR 0052 steg 11). */
export interface RejectedCandidateStorePort {
  existsByFingerprint(fingerprint: string): Promise<boolean>;
  save(rejected: RejectedCandidate): Promise<void>;
}

/** Port mot eksisterende korpus (kandidater + oppskrifter). */
export interface CorpusPort {
  /** Finnes fingeravtrykket fra før (kandidat eller importert oppskrift)? */
  hasFingerprint(fingerprint: string): Promise<boolean>;
  /** Sammenligningskandidater for semantisk dedup (navne-/ingrediensoverlapp). */
  findComparableRecipes(
    titleKey: string,
    ingredientLines: string[],
  ): Promise<RecipeDedupExistingRecipe[]>;
}

export interface ImportPipelineDeps {
  client: ModelClient;
  candidates: CandidateStorePort;
  rejected: RejectedCandidateStorePort;
  corpus: CorpusPort;
  /** Injiserbar klokke/id-generator for deterministiske tester. */
  now?: () => Date;
  createId?: () => string;
}

export interface ImportCandidateInput {
  /** Godkjent kilde (ADR 0051: approved + full + recipe). Orkestratoren stoler på kalleren her;
   *  publiserings-gaten verifiserer godkjenningen deterministisk før noe publiseres. */
  sourceRecordId: string;
  sourceUrl: string;
  /** Råinnhold fra snapshotet (crawleren leverer dette senere; manuell mating fungerer nå). */
  rawSourceContent: string;
  sourceTitle?: string;
}

export interface ImportPipelineResult {
  /** Kandidatens siste lagrede tilstand. */
  candidate: RecipeCandidate;
  /** ProvenanceRun-ene fra modellstegene, i kjørerekkefølge. */
  runs: ProvenanceRun[];
  outcome: "imported" | "rejected_prefilter" | "rejected_duplicate" | "halted";
  /** Hvilket steg som stoppet kandidaten ved `halted`. */
  haltedAt?: "extract" | "standardize" | "dedup";
  extract?: ExtractedRecipe;
  /** Standardisert utkast (parser-felter inkludert) ved vellykket import. */
  recipe?: Recipe;
}

function defaultCreateId(): string {
  return crypto.randomUUID();
}

function parseCandidate(value: unknown): RecipeCandidate {
  return validateOrThrow(RecipeCandidate, value, "RecipeCandidate");
}

export async function runImportPipeline(
  input: ImportCandidateInput,
  deps: ImportPipelineDeps,
): Promise<ImportPipelineResult> {
  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? defaultCreateId;
  const runs: ProvenanceRun[] = [];

  let candidate: RecipeCandidate = parseCandidate({
    id: createId(),
    status: "fetched",
    sourceRecordId: input.sourceRecordId,
    sourceUrl: input.sourceUrl,
    fingerprint: normalizeSourceUrlKey(input.sourceUrl),
    ...(input.sourceTitle ? { sourceTitle: input.sourceTitle } : {}),
    provenanceRunIds: [],
    discoveredAt: now().toISOString(),
    statusChangedAt: now().toISOString(),
  });
  await deps.candidates.save(candidate);

  /** Flytter kandidaten til neste status – statusmaskinen håndheves ved hver overgang. */
  async function advance(
    to: RecipeCandidateStatus,
    changes: Partial<RecipeCandidate> = {},
  ): Promise<void> {
    if (!canTransitionCandidate(candidate.status, to)) {
      throw new Error(
        `Ulovlig statusovergang ${candidate.status} → ${to} (programmeringsfeil i orkestratoren).`,
      );
    }
    candidate = parseCandidate({
      ...candidate,
      ...changes,
      status: to,
      statusChangedAt: now().toISOString(),
    });
    await deps.candidates.save(candidate);
  }

  /** Stopper kandidaten i gjeldende status med feilbeskrivelse (manuell oppfølging). */
  async function halt(
    at: NonNullable<ImportPipelineResult["haltedAt"]>,
    error: string,
  ): Promise<ImportPipelineResult> {
    candidate = parseCandidate({ ...candidate, lastError: error });
    await deps.candidates.save(candidate);
    return { candidate, runs, outcome: "halted", haltedAt: at };
  }

  async function reject(rejected: Omit<RejectedCandidate, "id" | "rejectedAt">): Promise<void> {
    await deps.rejected.save(
      validateOrThrow(RejectedCandidate, { ...rejected, id: createId(), rejectedAt: now().toISOString() }),
    );
    await advance("rejected");
  }

  // Steg 3: deterministisk dedup-forfilter (samme kildeside sett før?).
  const seenBefore =
    (await deps.rejected.existsByFingerprint(candidate.fingerprint)) ||
    (await deps.corpus.hasFingerprint(candidate.fingerprint));
  if (seenBefore) {
    await reject({
      candidateId: candidate.id,
      fingerprint: candidate.fingerprint,
      sourceUrl: candidate.sourceUrl,
      reason: "duplicate_prefilter",
    });
    return { candidate, runs, outcome: "rejected_prefilter" };
  }
  await advance("prefiltered");

  // Steg 4: ekstraksjon (kilde-tro fakta, kildespråk).
  const extraction = await extractRecipe(
    { rawSourceContent: input.rawSourceContent, sourceUrl: input.sourceUrl },
    deps.client,
  );
  runs.push(extraction.run);
  if (!extraction.data) {
    return halt("extract", extraction.run.errors.join("; ") || "Ekstraksjon validerte ikke.");
  }
  await advance("extracted", {
    provenanceRunIds: [...candidate.provenanceRunIds, extraction.run.id],
    sourceTitle: candidate.sourceTitle ?? extraction.data.title,
    sourceLanguage: extraction.data.language,
  });

  // Steg 5 (+6): standardisering til bokmål/stilguide – fyller også parser-feltene (v1).
  const standardization = await standardizeRecipe(
    {
      rawRecipeText: JSON.stringify(extraction.data),
      sourceDescription: `Hentet fra godkjent kilde (SourceRecord ${input.sourceRecordId}): ${input.sourceUrl}`,
    },
    deps.client,
  );
  runs.push(standardization.run);
  if (!standardization.data) {
    return halt(
      "standardize",
      standardization.run.errors.join("; ") || "Standardisering validerte ikke.",
    );
  }
  await advance("standardized", {
    provenanceRunIds: [...candidate.provenanceRunIds, standardization.run.id],
    recipeId: standardization.data.id,
  });
  // Parsing utføres av standardiseringsagenten (prompt v0.4.0) – ingen egen modellkjøring i v1.
  await advance("parsed");

  // Steg 7: semantisk dedup («samme rett?», lav terskel for forkastning).
  const comparable = await deps.corpus.findComparableRecipes(
    normalizeTitleKey(standardization.data.title),
    extraction.data.ingredientLines,
  );
  const dedup = await dedupRecipe(
    {
      candidateTitle: standardization.data.title,
      candidateIngredientNames: extraction.data.ingredientLines,
      existing: comparable,
    },
    deps.client,
  );
  runs.push(dedup.run);
  if (!dedup.data) {
    return halt("dedup", dedup.run.errors.join("; ") || "Dedup-vurderingen validerte ikke.");
  }
  candidate = parseCandidate({
    ...candidate,
    provenanceRunIds: [...candidate.provenanceRunIds, dedup.run.id],
  });
  if (dedup.data.decision === "duplicate") {
    await reject({
      candidateId: candidate.id,
      fingerprint: candidate.fingerprint,
      sourceUrl: candidate.sourceUrl,
      reason: "duplicate_semantic",
      duplicateOfRecipeId: dedup.data.duplicateOfRecipeId,
      notes: dedup.data.reasoning,
    });
    return { candidate, runs, outcome: "rejected_duplicate", extract: extraction.data };
  }
  if (dedup.data.decision === "needs_review") {
    return halt("dedup", `Semantisk dedup er usikker: ${dedup.data.reasoning}`);
  }
  await advance("deduped");

  return {
    candidate,
    runs,
    outcome: "imported",
    extract: extraction.data,
    recipe: standardization.data,
  };
}

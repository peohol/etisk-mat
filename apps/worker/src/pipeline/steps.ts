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
  type RecipeDedupDecision,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import type { RecipeDedupExistingRecipe } from "@etisk-mat/prompts";
import type { ModelClient } from "@etisk-mat/agents";
import { dedupRecipe } from "../workflows/dedupRecipe";
import { extractRecipe } from "../workflows/extractRecipe";
import { standardizeRecipe } from "../workflows/standardizeRecipe";

/**
 * Steg-funksjonene i import-halvdelen av orkestratoren (ADR 0052/0053).
 *
 * Hver funksjon kjører NØYAKTIG ett pipelinesteg mot injiserte porter, håndhever statusmaskinen
 * (`canTransitionCandidate`) og returnerer kandidatens nye tilstand + eventuell `ProvenanceRun`.
 * `runImportPipeline` komponerer dem i prosess (med én ModelClient); pipeline-CLI-en (ADR 0053)
 * kjører dem ett og ett med fil-baserte porter og en ekko-klient, slik at en Claude Code-Routine
 * kan være «modellen» uten API-nøkkel – med samme validering, låser og provenance.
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

/** Port mot eksisterende korpus (kandidater + importerte oppskrifter). */
export interface CorpusPort {
  /** Finnes fingeravtrykket fra før (annen kandidat eller importert oppskrift)? */
  hasFingerprint(fingerprint: string): Promise<boolean>;
  /** Sammenligningskandidater for semantisk dedup (navne-/ingrediensoverlapp). */
  findComparableRecipes(
    titleKey: string,
    ingredientLines: string[],
  ): Promise<RecipeDedupExistingRecipe[]>;
}

/** Portene + injiserbar klokke/id-generator (modellklienten holdes utenfor – den er per steg). */
export interface PipelineStores {
  candidates: CandidateStorePort;
  rejected: RejectedCandidateStorePort;
  corpus: CorpusPort;
  now?: () => Date;
  createId?: () => string;
}

export interface StepResult<TData = undefined> {
  /** Kandidatens nye, lagrede tilstand. */
  candidate: RecipeCandidate;
  /** Modellkjøringen steget gjorde (mangler for det deterministiske forfilteret). */
  run?: ProvenanceRun;
  /** advanced = neste status; rejected = arkivert + rejected; halted = står i ro med lastError. */
  outcome: "advanced" | "rejected" | "halted";
  data?: TData;
}

function nowOf(stores: PipelineStores): () => Date {
  return stores.now ?? (() => new Date());
}

function createIdOf(stores: PipelineStores): () => string {
  return stores.createId ?? (() => crypto.randomUUID());
}

function parseCandidate(value: unknown): RecipeCandidate {
  return validateOrThrow(RecipeCandidate, value, "RecipeCandidate");
}

/** Flytter kandidaten til neste status – statusmaskinen håndheves ved hver overgang. */
export async function advanceCandidate(
  candidate: RecipeCandidate,
  to: RecipeCandidateStatus,
  changes: Partial<RecipeCandidate>,
  stores: PipelineStores,
): Promise<RecipeCandidate> {
  if (!canTransitionCandidate(candidate.status, to)) {
    throw new Error(
      `Ulovlig statusovergang ${candidate.status} → ${to} (programmeringsfeil i orkestratoren).`,
    );
  }
  // En vellykket overgang nullstiller gammel lastError (fra et tidligere stoppet forsøk),
  // med mindre kalleren eksplisitt setter en ny.
  const { lastError: _staleError, ...rest } = candidate;
  const next = parseCandidate({
    ...rest,
    ...changes,
    status: to,
    statusChangedAt: nowOf(stores)().toISOString(),
  });
  await stores.candidates.save(next);
  return next;
}

/** Stopper kandidaten i gjeldende status med feilbeskrivelse (manuell oppfølging / nytt forsøk). */
export async function haltCandidate(
  candidate: RecipeCandidate,
  error: string,
  stores: PipelineStores,
): Promise<RecipeCandidate> {
  const next = parseCandidate({ ...candidate, lastError: error });
  await stores.candidates.save(next);
  return next;
}

/** Den faste kildebeskrivelsen standardiseringssteget bruker (provenance i utdata). */
export function standardizeSourceDescription(
  candidate: Pick<RecipeCandidate, "sourceRecordId" | "sourceUrl">,
): string {
  return `Hentet fra godkjent kilde (SourceRecord ${candidate.sourceRecordId}): ${candidate.sourceUrl}`;
}

/** Oppretter og lagrer en ny kandidat i status `fetched`. */
export async function startCandidate(
  input: { sourceRecordId: string; sourceUrl: string; sourceTitle?: string },
  stores: PipelineStores,
): Promise<RecipeCandidate> {
  const timestamp = nowOf(stores)().toISOString();
  const candidate = parseCandidate({
    id: createIdOf(stores)(),
    status: "fetched",
    sourceRecordId: input.sourceRecordId,
    sourceUrl: input.sourceUrl,
    fingerprint: normalizeSourceUrlKey(input.sourceUrl),
    ...(input.sourceTitle ? { sourceTitle: input.sourceTitle } : {}),
    provenanceRunIds: [],
    discoveredAt: timestamp,
    statusChangedAt: timestamp,
  });
  await stores.candidates.save(candidate);
  return candidate;
}

/** Steg 3: deterministisk dedup-forfilter (samme kildeside sett før?). Ingen modellkall. */
export async function runPrefilterStep(
  candidate: RecipeCandidate,
  stores: PipelineStores,
): Promise<StepResult> {
  const seenBefore =
    (await stores.rejected.existsByFingerprint(candidate.fingerprint)) ||
    (await stores.corpus.hasFingerprint(candidate.fingerprint));
  if (seenBefore) {
    await stores.rejected.save(
      validateOrThrow(
        RejectedCandidate,
        {
          id: createIdOf(stores)(),
          candidateId: candidate.id,
          fingerprint: candidate.fingerprint,
          sourceUrl: candidate.sourceUrl,
          reason: "duplicate_prefilter",
          rejectedAt: nowOf(stores)().toISOString(),
        },
        "RejectedCandidate",
      ),
    );
    return {
      candidate: await advanceCandidate(candidate, "rejected", {}, stores),
      outcome: "rejected",
    };
  }
  return {
    candidate: await advanceCandidate(candidate, "prefiltered", {}, stores),
    outcome: "advanced",
  };
}

/** Steg 4: ekstraksjon (kilde-tro fakta, kildespråk). */
export async function runExtractStep(
  candidate: RecipeCandidate,
  rawSourceContent: string,
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<ExtractedRecipe>> {
  const extraction = await extractRecipe(
    { rawSourceContent, sourceUrl: candidate.sourceUrl },
    client,
  );
  if (!extraction.data) {
    const halted = await haltCandidate(
      candidate,
      extraction.run.errors.join("; ") || "Ekstraksjon validerte ikke.",
      stores,
    );
    return { candidate: halted, run: extraction.run, outcome: "halted" };
  }
  const advanced = await advanceCandidate(
    candidate,
    "extracted",
    {
      provenanceRunIds: [...candidate.provenanceRunIds, extraction.run.id],
      sourceTitle: candidate.sourceTitle ?? extraction.data.title,
      sourceLanguage: extraction.data.language,
    },
    stores,
  );
  return { candidate: advanced, run: extraction.run, outcome: "advanced", data: extraction.data };
}

/** Steg 5 (+6): standardisering til bokmål/stilguide – fyller også parser-feltene (v1). */
export async function runStandardizeStep(
  candidate: RecipeCandidate,
  extract: ExtractedRecipe,
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<Recipe>> {
  const standardization = await standardizeRecipe(
    {
      rawRecipeText: JSON.stringify(extract),
      sourceDescription: standardizeSourceDescription(candidate),
    },
    client,
  );
  if (!standardization.data) {
    const halted = await haltCandidate(
      candidate,
      standardization.run.errors.join("; ") || "Standardisering validerte ikke.",
      stores,
    );
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  let advanced = await advanceCandidate(
    candidate,
    "standardized",
    {
      provenanceRunIds: [...candidate.provenanceRunIds, standardization.run.id],
      recipeId: standardization.data.id,
    },
    stores,
  );
  // Parsing utføres av standardiseringsagenten (prompt v0.4.0) – ingen egen modellkjøring i v1.
  advanced = await advanceCandidate(advanced, "parsed", {}, stores);
  return {
    candidate: advanced,
    run: standardization.run,
    outcome: "advanced",
    data: standardization.data,
  };
}

/** Steg 7: semantisk dedup («samme rett?», lav terskel for forkastning). */
export async function runDedupStep(
  candidate: RecipeCandidate,
  artifacts: { extract: ExtractedRecipe; recipe: Recipe },
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<RecipeDedupDecision>> {
  const comparable = await stores.corpus.findComparableRecipes(
    normalizeTitleKey(artifacts.recipe.title),
    artifacts.extract.ingredientLines,
  );
  const dedup = await dedupRecipe(
    {
      candidateTitle: artifacts.recipe.title,
      candidateIngredientNames: artifacts.extract.ingredientLines,
      existing: comparable,
    },
    client,
  );
  if (!dedup.data) {
    const halted = await haltCandidate(
      candidate,
      dedup.run.errors.join("; ") || "Dedup-vurderingen validerte ikke.",
      stores,
    );
    return { candidate: halted, run: dedup.run, outcome: "halted" };
  }
  const withRun = parseCandidate({
    ...candidate,
    provenanceRunIds: [...candidate.provenanceRunIds, dedup.run.id],
  });
  if (dedup.data.decision === "duplicate") {
    await stores.rejected.save(
      validateOrThrow(
        RejectedCandidate,
        {
          id: createIdOf(stores)(),
          candidateId: withRun.id,
          fingerprint: withRun.fingerprint,
          sourceUrl: withRun.sourceUrl,
          reason: "duplicate_semantic",
          duplicateOfRecipeId: dedup.data.duplicateOfRecipeId,
          notes: dedup.data.reasoning,
          rejectedAt: nowOf(stores)().toISOString(),
        },
        "RejectedCandidate",
      ),
    );
    return {
      candidate: await advanceCandidate(withRun, "rejected", {}, stores),
      run: dedup.run,
      outcome: "rejected",
      data: dedup.data,
    };
  }
  if (dedup.data.decision === "needs_review") {
    const halted = await haltCandidate(
      withRun,
      `Semantisk dedup er usikker: ${dedup.data.reasoning}`,
      stores,
    );
    return { candidate: halted, run: dedup.run, outcome: "halted", data: dedup.data };
  }
  return {
    candidate: await advanceCandidate(withRun, "deduped", {}, stores),
    run: dedup.run,
    outcome: "advanced",
    data: dedup.data,
  };
}

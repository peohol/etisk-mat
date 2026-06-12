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
  type SourceRecord,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import type { RecipeDedupExistingRecipe } from "@etisk-mat/prompts";
import type { ModelClient } from "@etisk-mat/agents";
import { sourceRecords as registrySourceRecords } from "@etisk-mat/sources";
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
  /** Kilderegisteret stegene slår opp i. Default: det delte registeret (@etisk-mat/sources);
   *  overstyres kun i tester (fixtures skal ikke inn i det reelle registeret). */
  sourceRecords?: SourceRecord[];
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

/** Slår opp kandidatens kilde i registeret (injisert i test, ellers det delte registeret). */
export function sourceRecordOf(
  stores: Pick<PipelineStores, "sourceRecords">,
  sourceRecordId: string,
): SourceRecord | undefined {
  return (stores.sourceRecords ?? registrySourceRecords).find(
    (record) => record.id === sourceRecordId,
  );
}

/** Hostnavn uten ledende «www.» – for domenesammenligning mot registeret. */
function comparableHost(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

/**
 * Deterministisk kildepolicy-sjekk for oppskriftsimport (ADR 0051/0055): kilden må finnes i
 * registeret og være `approved` + `allowedUse: full` + godkjent for `recipe`, `manual` må være
 * tillatt hentemetode (fil-innboksen ER manuell registrering, ADR 0053), og kandidatens URL må
 * ligge på samme domene som registeroppføringen. Returnerer `null` når alt er i orden, ellers
 * en forklarende feiltekst (brukes til å avvise/stoppe FØR noe arbeid gjøres).
 */
export function recipeImportPolicyViolation(
  record: SourceRecord | undefined,
  input: { sourceRecordId: string; sourceUrl: string },
): string | null {
  if (!record) {
    return `Kilden «${input.sourceRecordId}» finnes ikke i kilderegisteret (@etisk-mat/sources).`;
  }
  if (record.approvalStatus !== "approved") {
    return `Kilden «${record.id}» er ikke godkjent (approvalStatus: ${record.approvalStatus}).`;
  }
  if (record.allowedUse !== "full") {
    return `Kilden «${record.id}» tillater ikke full bruk (allowedUse: ${record.allowedUse}).`;
  }
  if (!record.allowedForDimensions.includes("recipe")) {
    return `Kilden «${record.id}» er ikke godkjent for dimensjonen «recipe» (godkjent: ${record.allowedForDimensions.join(", ") || "ingen"}).`;
  }
  if (!record.retrievalMethodsAllowed.includes("manual")) {
    return `Kilden «${record.id}» tillater ikke manuell henting (retrievalMethodsAllowed: ${record.retrievalMethodsAllowed.join(", ") || "ingen"}); fil-innboksen er manuell registrering (ADR 0053).`;
  }
  const inputHost = comparableHost(input.sourceUrl);
  const recordHost = record.url ? comparableHost(record.url) : undefined;
  if (recordHost !== undefined && inputHost !== recordHost) {
    return `Kilde-URL-en (${input.sourceUrl}) ligger ikke på registeroppføringens domene (${record.url}).`;
  }
  return null;
}

/**
 * Pakker modellklienten slik at de MEKANISKE provenance-feltene i standardiseringssvaret settes
 * deterministisk (ADR 0055): `source` bygges alltid fra kandidaten + kilderegisteret – aldri av
 * modellen – og `createdAt`/`updatedAt` fylles inn når de mangler. Resten av svaret beholdes
 * uendret, og valideres som før mot Recipe-skjemaet i runAgent. Svar som ikke er parsbar JSON
 * passerer urørt (runAgent gir da needs_review med JSON-feilen).
 */
function withDeterministicProvenance(
  client: ModelClient,
  context: {
    candidate: Pick<RecipeCandidate, "id" | "sourceRecordId" | "sourceUrl" | "sourceTitle" | "discoveredAt">;
    record: SourceRecord;
    extractTitle: string;
    now: () => Date;
  },
): ModelClient {
  return {
    generate: async (request) => {
      const response = await client.generate(request);
      let parsed: unknown;
      try {
        parsed = JSON.parse(response.text) as unknown;
      } catch {
        return response;
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return response;
      const value = parsed as Record<string, unknown>;
      const recipeId =
        typeof value.id === "string" && value.id.length > 0 ? value.id : context.candidate.id;
      const timestamp = context.now().toISOString();
      const next = {
        ...value,
        source: {
          id: `srcmeta-${recipeId.replace(/^recipe-/, "")}`,
          sourceRecordId: context.candidate.sourceRecordId,
          sourceType: context.record.sourceType,
          title: context.candidate.sourceTitle ?? context.extractTitle,
          url: context.candidate.sourceUrl,
          retrievedAt: context.candidate.discoveredAt,
          retrievalMethod: "manual",
          reliabilityTier: context.record.reliabilityTier,
          ...(context.record.publisher ? { publisher: context.record.publisher } : {}),
          ...(context.record.license ? { license: context.record.license } : {}),
        },
        createdAt: typeof value.createdAt === "string" ? value.createdAt : timestamp,
        updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : timestamp,
      };
      return { ...response, text: JSON.stringify(next) };
    },
  };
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
  // Kildepolicy-gate (defense-in-depth; CLI-en sjekker også ved start) + deterministisk
  // provenance: source-blokken bygges av pipelinen, aldri av modellen (ADR 0055).
  const record = sourceRecordOf(stores, candidate.sourceRecordId);
  const violation = recipeImportPolicyViolation(record, candidate);
  if (violation !== null || record === undefined) {
    const halted = await haltCandidate(candidate, violation ?? "Ukjent kilde.", stores);
    return { candidate: halted, outcome: "halted" };
  }
  const standardization = await standardizeRecipe(
    {
      rawRecipeText: JSON.stringify(extract),
      sourceDescription: standardizeSourceDescription(candidate),
    },
    withDeterministicProvenance(client, {
      candidate,
      record,
      extractTitle: extract.title,
      now: nowOf(stores),
    }),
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

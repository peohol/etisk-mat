import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  ExtractedRecipe,
  MIN_MERGE_CONFIDENCE,
  Recipe,
  RecipeIngredient,
  hasPackageWeightNote,
  normalizeTitleKey,
  unknownEquipmentNames,
  withDecidedPackageWeights,
  withCookingWaterFromSteps,
  withLiquidFromSteps,
  withWeightsFromSourceRange,
  type EvidenceItem,
  type SourceRecord,
  type RecipeCandidate,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import {
  explanationGenerationPrompt,
  guidedStepGenerationPrompt,
  recipeCanonicalizationPrompt,
  recipeDedupPrompt,
  recipeExtractionPrompt,
  recipeStandardizationPrompt,
  skepticReviewPrompt,
  type CanonicalIngredientCandidate,
} from "@etisk-mat/prompts";
import { createStubModelClient, type ModelClient } from "@etisk-mat/agents";
import { loadCatalogReadiness } from "@etisk-mat/repository";
import { loadPipelineDbOverlay, withDbOverlay, type PipelineDbOverlay } from "./dbOverlay";
import {
  clearRecipeResults,
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
  listImportedRecipes,
  loadCandidate,
  explanationArtifactExists,
  loadExplanation,
  loadScores,
  scoresArtifactExists,
  saveCanonicalizations,
  saveEvidenceReport,
  listPublishedRecipe,
  saveExplanation,
  saveGuidedSteps,
  saveImportedRecipe,
  saveRecipeAndWorkCopy,
  saveExtract,
  saveReview,
  saveUsedStepDraft,
  saveRun,
  saveScores,
  updateImportedRecipe,
} from "./fileStores";
import {
  recipeCanonicalizationReferences,
  recipeGuidedStepContext,
  recipeImportPolicyViolation,
  runCanonicalizeStep,
  recipeAssessmentSummary,
  recipeSkepticContext,
  recipeSubjectDescription,
  runDedupStep,
  runEquipStep,
  runExplainStep,
  runExtractStep,
  runGatherEvidenceStep,
  runPrefilterStep,
  runReviewStep,
  workflowFindings,
  runScoreStep,
  runStandardizeStep,
  sourceRecordOf,
  standardizeSourceDescription,
  startCandidate,
  type PipelineStores,
  type StepResult,
  waitsForAvailability,
} from "./steps";

const WAITS_FOR_AVAILABILITY =
  "venter på Kunnskap: varen må vurderes i data/availability/, eller retten må tilpasses. Den går videre i neste kjøring når det er på main";

/**
 * CLI-kjernen for den Routine-kjørbare import-pipelinen (ADR 0053).
 *
 * Fil-håndtrykket: `start` skriver den EKSAKTE versjonerte prompten til en fil; Claude Code
 * (Routinen, på abonnement – ingen API-nøkkel) skriver svaret til en svar-fil; `submit` mater
 * svaret gjennom det ordinære steget via en ekko-`ModelClient`, slik at validering, låser,
 * statusmaskin og `ProvenanceRun` er NØYAKTIG som med en direkte API-klient. Ugyldige svar gir
 * `halted` med valideringsfeil – da rettes svar-filen og `submit` kjøres på nytt (statusen står
 * urørt, så det er trygt).
 */

export const INBOX_ITEM_SCHEMA = z.object({
  /** Godkjent kilde (ADR 0051: approved + full + recipe i kilderegisteret). */
  sourceRecordId: z.string().min(1),
  sourceUrl: z.string().url(),
  sourceTitle: z.string().min(1).optional(),
  /** Råinnhold (tekst/HTML) fra kildesiden. */
  rawSourceContent: z.string().min(1),
  /** Innsendingen fra admin elementet kom fra; følger med til kandidaten. */
  submissionId: z.string().min(1).optional(),
});
export type InboxItem = z.infer<typeof INBOX_ITEM_SCHEMA>;

export type SubmitStep =
  | "extract"
  | "standardize"
  | "dedup"
  | "canonicalize"
  | "evidence"
  | "score"
  | "explain"
  | "equip"
  | "review";

/** Steg som er DETERMINISTISKE (ingen modell/svar-fil): kjøres rett av CLI-en. */
const DETERMINISTIC_STEPS: ReadonlySet<SubmitStep> = new Set<SubmitStep>(["evidence", "score"]);

export interface CliResult {
  /** Menneskelesbar oppsummering (skrives til stdout). */
  message: string;
  /** false = forventet stopp (ugyldig svar / usikker dedup) som krever retting + nytt forsøk. */
  ok: boolean;
}

interface CliIo {
  now?: () => Date;
  createId?: () => string;
  /** Modellnavnet som spores i provenance for Routine-leverte svar. */
  modelName?: string;
  /** Kilderegister-overstyring for tester. Default: det delte registeret (@etisk-mat/sources). */
  sourceRecords?: SourceRecord[];
  /** Basis-ingredienskorpus-overstyring for tester. Default: Matvaretabellen-importen. */
  canonicalIngredients?: CanonicalIngredientCandidate[];
  /** Ernæringsbevis-overstyring for tester. Default: Matvaretabellen-importens EvidenceItem-er. */
  nutritionEvidence?: EvidenceItem[];
  /** Miljøbevis-overstyring for tester. Default: @etisk-mat/impact (P&N/AGRIBALYSE/DeDuCE). */
  environmentEvidence?: EvidenceItem[];
  /**
   * Fyllinger fra databasen (ADR 0177) for stegene som skårer og vurderer. `null` slår lesingen av
   * (tester); utelatt leses de når Supabase er satt opp i miljøet.
   */
  dbOverlay?: PipelineDbOverlay | null;
}

/**
 * Stegene som leser bevis, og som derfor må se databasens fyllinger, og stegene som velger blant
 * ingrediensene (`standardize` skriver kanoniserings-prompten, `canonicalize` kontrollerer svaret), som må
 * utelate slettede ingredienser likt.
 */
const DB_OVERLAY_STEPS: ReadonlySet<SubmitStep> = new Set([
  "standardize",
  "canonicalize",
  "evidence",
  "score",
  "review",
]);

function workDir(baseDir: string, candidateId: string): string {
  return path.join(baseDir, "work", candidateId);
}

function workPath(baseDir: string, candidateId: string, file: string): string {
  return path.join(workDir(baseDir, candidateId), file);
}

async function writeText(filePath: string, text: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, text.endsWith("\n") ? text : `${text}\n`, "utf8");
}

/** Kanonisk form for sammenligningsgrunnlaget – brukes til ferskhetssjekken før dedup-submit. */
function canonicalComparables(
  comparable: { recipeId: string; title: string; ingredientNames: string[] }[],
): string {
  return JSON.stringify(
    [...comparable].sort((a, b) =>
      a.recipeId < b.recipeId ? -1 : a.recipeId > b.recipeId ? 1 : 0,
    ),
  );
}

/**
 * Skriver dedup-prompten + sammenligningsgrunnlaget den ble bygget på. Grunnlaget sjekkes mot
 * korpuset ved submit: har det endret seg (ny oppskrift importert i mellomtiden), regenereres
 * prompten og et nytt svar kreves – et utdatert «unique»-svar skal aldri aksepteres mot et
 * nyere korpus.
 */
async function writeDedupPrompt(
  baseDir: string,
  candidateId: string,
  recipeTitle: string,
  ingredientLines: string[],
  stores: ReturnType<typeof createFilePipelineStores>,
): Promise<{ recipeId: string; title: string; ingredientNames: string[] }[]> {
  const comparable = await stores.corpus.findComparableRecipes(
    normalizeTitleKey(recipeTitle),
    ingredientLines,
  );
  await writeText(
    workPath(baseDir, candidateId, "dedup.prompt.md"),
    recipeDedupPrompt({
      candidateTitle: recipeTitle,
      candidateIngredientNames: ingredientLines,
      existing: comparable,
    }),
  );
  await writeText(
    workPath(baseDir, candidateId, "dedup.comparables.json"),
    canonicalComparables(comparable),
  );
  return comparable;
}

/** Kanonisk form for ingredienskorpuset – brukes til ferskhetssjekken før canonicalize-submit. */
function canonicalIngredientCorpus(candidates: CanonicalIngredientCandidate[]): string {
  return JSON.stringify([...candidates].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
}

/**
 * Skriver kanoniserings-prompten + korpus-snapshotet den ble bygget på. Snapshotet sjekkes mot
 * korpuset ved submit (samme mønster som dedup): har det endret seg (nytt ingrediens-utkast
 * importert i mellomtiden), regenereres prompten og et nytt svar kreves.
 */
async function writeCanonicalizePrompt(
  baseDir: string,
  candidateId: string,
  recipe: Recipe,
  extract: ExtractedRecipe,
  stores: PipelineStores,
): Promise<void> {
  const candidates = await stores.ingredients.listCanonical();
  await writeText(
    workPath(baseDir, candidateId, "canonicalize.prompt.md"),
    recipeCanonicalizationPrompt({
      references: recipeCanonicalizationReferences(recipe, extract),
      candidates,
      minMergeConfidence: MIN_MERGE_CONFIDENCE,
    }),
  );
  await writeText(
    workPath(baseDir, candidateId, "canonicalize.corpus.json"),
    canonicalIngredientCorpus(candidates),
  );
}

/**
 * Skriver forklarings-prompten fra rettens skårer (deterministisk grunnlag). Genereres ved
 * skåre-suksess og (re)genereres ved første explain-submit hvis svar-filen mangler.
 */
async function writeExplainPrompt(
  baseDir: string,
  candidateId: string,
  recipe: Recipe,
  scores: Parameters<typeof recipeAssessmentSummary>[0],
): Promise<void> {
  await writeText(
    workPath(baseDir, candidateId, "explain.prompt.md"),
    explanationGenerationPrompt({
      subjectType: "recipe",
      subjectDescription: recipeSubjectDescription(recipe),
      assessmentSummary: recipeAssessmentSummary(scores),
    }),
  );
}

/**
 * Skriver utstyrs-/veiledede-steg-prompten fra oppskriften (tittel, ingredienslinjer med navn/kategori,
 * fritekst-fremgangsmåte) + ev. admin-beskjeder fra forrige vurderingsrunde (ADR 0160). Genereres ved
 * forklarings-suksess og (re)genereres ved første equip-submit hvis svar-filen mangler (samme
 * robusthet som kanonisering/forklaring).
 */
export async function writeEquipPrompt(
  baseDir: string,
  candidateId: string,
  recipe: Recipe,
  stores: PipelineStores,
): Promise<void> {
  await writeText(
    workPath(baseDir, candidateId, "equip.prompt.md"),
    guidedStepGenerationPrompt(await recipeGuidedStepContext(recipe, stores, candidateId)),
  );
}

/**
 * Skriver skeptiker-prompten fra evidenspakken (kilde, skårer, forklaringer) + ev. admin-beskjeder
 * fra forrige vurderingsrunde (ADR 0160, så skeptikeren kontrollerer at de er fulgt). Genereres ved
 * utstyrs-suksess og (re)genereres ved første review-submit hvis svar-filen mangler.
 */
async function writeReviewPrompt(
  baseDir: string,
  candidateId: string,
  recipe: Recipe,
  scores: Parameters<typeof recipeSkepticContext>[2],
  explanation: Parameters<typeof recipeSkepticContext>[3],
  stores: PipelineStores,
): Promise<void> {
  await writeText(
    workPath(baseDir, candidateId, "review.prompt.md"),
    skepticReviewPrompt(
      await recipeSkepticContext(candidateId, recipe, scores, explanation, stores),
    ),
  );
}

/** Ekko-klient: «modellen» er svar-filen Routinen skrev. Spores ærlig i provenance. */
function echoClient(responseText: string, modelName: string): ModelClient {
  return createStubModelClient(() => responseText, {
    provider: "anthropic",
    name: modelName,
  });
}

/** Lagrer kildeteksten i arbeidsmappa. */
export async function writeSource(
  baseDir: string,
  candidateId: string,
  item: InboxItem,
): Promise<void> {
  await writeText(workPath(baseDir, candidateId, "inbox.json"), JSON.stringify(item, null, 2));
  await writeText(workPath(baseDir, candidateId, "source.txt"), item.rawSourceContent);
}

const previousLinesPath = (baseDir: string, candidateId: string): string =>
  workPath(baseDir, candidateId, "previous-lines.json");

/**
 * Tar vare på linjene når en ny lesing av kilden erstatter en oppskrift med godkjent pakkevekt, så
 * kanoniseringen kan bruke vekten på de samme linjene. Alle linjene tas med, for en linje som sto flere ganger,
 * får ikke vekten. Et nytt forsøk skriver ikke over dem.
 */
async function keepPreviousLines(
  baseDir: string,
  candidateId: string,
  recipeId: string,
): Promise<void> {
  if (existsSync(previousLinesPath(baseDir, candidateId))) return;
  const previous = (await listImportedRecipes(baseDir)).find(
    ({ recipe }) => recipe.id === recipeId,
  );
  const lines = previous?.recipe.ingredients ?? [];
  if (!lines.some(hasPackageWeightNote)) return;
  await writeText(previousLinesPath(baseDir, candidateId), JSON.stringify(lines, null, 2));
}

async function readPreviousLines(
  baseDir: string,
  candidateId: string,
): Promise<RecipeIngredient[]> {
  const file = previousLinesPath(baseDir, candidateId);
  if (!existsSync(file)) return [];
  return validateOrThrow(
    z.array(RecipeIngredient),
    JSON.parse(await readFile(file, "utf8")),
    "RecipeIngredient[]",
  );
}

/** Kildeteksten kandidaten sist ble lest fra, eller `undefined` når den ikke er lagret. */
export async function readSource(
  baseDir: string,
  candidateId: string,
): Promise<string | undefined> {
  return readFile(workPath(baseDir, candidateId, "source.txt"), "utf8").catch(() => undefined);
}

export async function writeExtractPrompt(
  baseDir: string,
  candidateId: string,
  { rawSourceContent, sourceUrl }: InboxItem,
): Promise<void> {
  await writeText(
    workPath(baseDir, candidateId, "extract.prompt.md"),
    recipeExtractionPrompt({ rawSourceContent, sourceUrl }),
  );
}

export function nextInstruction(baseDir: string, candidateId: string, step: SubmitStep): string {
  // Deterministiske steg har verken prompt eller svar-fil – kjør submit direkte.
  if (DETERMINISTIC_STEPS.has(step)) {
    return `NESTE (deterministisk – ingen svar-fil): kjør pnpm pipeline submit --candidate ${candidateId} --step ${step}`;
  }
  const prompts: Record<Exclude<SubmitStep, "evidence" | "score">, string> = {
    extract: "extract.prompt.md",
    standardize: "standardize.prompt.md",
    dedup: "dedup.prompt.md",
    canonicalize: "canonicalize.prompt.md",
    explain: "explain.prompt.md",
    equip: "equip.prompt.md",
    review: "review.prompt.md",
  };
  const prompt = workPath(
    baseDir,
    candidateId,
    prompts[step as Exclude<SubmitStep, "evidence" | "score">],
  );
  const response = workPath(baseDir, candidateId, `${step}.response.json`);
  return [
    `NESTE: les ${prompt}`,
    `svar med KUN JSON i ${response}`,
    `og kjør: pnpm pipeline submit --candidate ${candidateId} --step ${step}`,
  ].join("\n  ");
}

function describeHalt(result: StepResult<unknown>): string {
  const validationErrors = result.run?.outputs[0]?.validationErrors ?? [];
  const detail = validationErrors.length
    ? `Valideringsfeil:\n${validationErrors.join("\n").slice(0, 3000)}`
    : (result.candidate.lastError ?? "Ukjent feil.");
  return [
    `STOPPET (status uendret: ${result.candidate.status}).`,
    detail,
    waitsForAvailability(result.candidate)
      ? WAITS_FOR_AVAILABILITY
      : "Rett svar-filen og kjør samme submit-kommando på nytt.",
  ].join("\n");
}

/** `pipeline start --inbox <fil>`: kandidat + forfilter + ekstraksjons-prompt. */
export async function handleStart(
  inboxFileName: string,
  baseDir: string,
  io: CliIo = {},
): Promise<CliResult> {
  await ensurePipelineDirs(baseDir);
  const inboxPath = path.join(baseDir, "inbox", inboxFileName);
  const item = INBOX_ITEM_SCHEMA.parse(JSON.parse(await readFile(inboxPath, "utf8")));

  // Deterministisk kildepolicy-gate (ADR 0051/0055) FØR noe arbeid gjøres: avvises kilden,
  // ligger innboks-fila urørt igjen (ingen kandidat, ingenting arkivert).
  const violation = recipeImportPolicyViolation(
    sourceRecordOf({ sourceRecords: io.sourceRecords }, item.sourceRecordId),
    item,
  );
  if (violation !== null) {
    return {
      ok: false,
      message: `AVVIST av kildepolicyen (ADR 0051): ${violation}\nInnboks-fila er urørt. Rett kilderegisteret (packages/sources) eller innboks-elementet, og kjør start på nytt.`,
    };
  }

  const stores = createFilePipelineStores(baseDir, {
    now: io.now,
    createId: io.createId,
    sourceRecords: io.sourceRecords,
    canonicalIngredients: io.canonicalIngredients,
  });
  const candidate = await startCandidate(item, stores);

  // Arkiver innboks-elementet i arbeidsmappa og fjern originalen (hindrer dobbel start).
  await writeSource(baseDir, candidate.id, item);
  await rm(inboxPath);

  const prefilterStores = createFilePipelineStores(baseDir, {
    excludeCandidateId: candidate.id,
    now: io.now,
    createId: io.createId,
    sourceRecords: io.sourceRecords,
    canonicalIngredients: io.canonicalIngredients,
  });
  const prefilter = await runPrefilterStep(candidate, prefilterStores);
  if (prefilter.outcome === "rejected") {
    return {
      ok: true,
      message: `FORKASTET i forfilteret (kjent kildeside): ${candidate.fingerprint}. Kandidat ${candidate.id} er arkivert.`,
    };
  }

  await writeExtractPrompt(baseDir, candidate.id, item);
  return {
    ok: true,
    message: `Kandidat ${candidate.id} opprettet (${prefilter.candidate.status}).\n  ${nextInstruction(baseDir, candidate.id, "extract")}`,
  };
}

/**
 * Oppskriften slik bevis- og skåringssteget skal regne på den. Her leses også kildens fremgangsmåte, for den kan si
 * at vekten på en boks er med væsken (#1078), eller at kokevannet helles av (#1121). Kildelinjene kan oppgi vekten av et
 * stykke som et intervall (#1124). Endrer det oppskriften, lagres den, så senere steg og nettstedet ser det samme. Begge stegene gjør det, så en oppskrift som alt er forbi kanoniseringen, også får det.
 */
async function readRecipeForCalculation(
  baseDir: string,
  candidateId: string,
  { ingredients }: Pick<PipelineStores, "ingredients">,
): Promise<Recipe> {
  const recipe = validateOrThrow(
    Recipe,
    JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
    "Recipe",
  );
  const extractFile = workPath(baseDir, candidateId, "extract.json");
  const sourceSteps = existsSync(extractFile)
    ? validateOrThrow(
        ExtractedRecipe,
        JSON.parse(await readFile(extractFile, "utf8")),
        "ExtractedRecipe",
      ).steps
    : [];
  const names = new Map<string, string>();
  for (const { ingredientId } of recipe.ingredients) {
    const ingredient = await ingredients.getById(ingredientId);
    if (ingredient) names.set(ingredientId, ingredient.canonicalName);
  }
  const nameOf = (id: string) => names.get(id);
  const weighed = {
    ...recipe,
    ingredients: withWeightsFromSourceRange(recipe.ingredients),
  };
  const marked = withCookingWaterFromSteps(
    withLiquidFromSteps(weighed, sourceSteps, nameOf),
    sourceSteps,
    nameOf,
  );
  if (isDeepStrictEqual(marked, recipe)) return recipe;
  await saveRecipeAndWorkCopy(baseDir, candidateId, marked);
  return marked;
}

/** `pipeline submit --candidate <id> --step <extract|standardize|dedup>`. */
export async function handleSubmit(
  candidateId: string,
  step: SubmitStep,
  baseDir: string,
  io: CliIo = {},
): Promise<CliResult> {
  const expectedStatus: Record<SubmitStep, string> = {
    extract: "prefiltered",
    standardize: "extracted",
    dedup: "parsed",
    canonicalize: "deduped",
    evidence: "canonicalized",
    score: "evidence_gathered",
    explain: "scored",
    equip: "explained",
    review: "equipped",
  };
  const stored = await loadCandidate(baseDir, candidateId);
  // En feil i uthentingen oppdages ofte først når standardiseringen stoppes. Da sendes den inn på nytt.
  const candidate: RecipeCandidate =
    step === "extract" && stored.status === "extracted"
      ? { ...stored, status: "prefiltered" }
      : stored;
  if (candidate.status !== expectedStatus[step]) {
    return {
      ok: false,
      message: `Kandidaten har status «${candidate.status}», men steget «${step}» krever «${expectedStatus[step]}». Kjør «pnpm pipeline status» for å se neste handling.`,
    };
  }

  const fileStores = createFilePipelineStores(baseDir, {
    excludeCandidateId: candidateId,
    now: io.now,
    createId: io.createId,
    sourceRecords: io.sourceRecords,
    canonicalIngredients: io.canonicalIngredients,
    nutritionEvidence: io.nutritionEvidence,
    environmentEvidence: io.environmentEvidence,
  });
  const stores = withDbOverlay(
    fileStores,
    DB_OVERLAY_STEPS.has(step)
      ? io.dbOverlay === undefined
        ? await loadPipelineDbOverlay(fileStores.ingredients)
        : (io.dbOverlay ?? undefined)
      : undefined,
  );

  // Deterministisk steg (ADR 0057): ingen svar-fil – kjør beleggingen direkte mot godkjente,
  // strukturerte kilder (Matvaretabellen). Ernæringsbevis er kode, ikke KI (sterkere garanti).
  if (step === "evidence") {
    const recipe = await readRecipeForCalculation(baseDir, candidateId, stores);
    const result = await runGatherEvidenceStep(candidate, recipe, stores);
    if (result.run) await saveRun(baseDir, result.run);
    // Levedyktighets-gaten (ADR 0093, reviderer ADR 0089): retten kan ha blitt HOLDT TILBAKE fordi den
    // er for tynn til å gi NOEN delskår. Det er et forventet, gyldig utfall (status endret til
    // blocked_on_ingredients – en admin-kø for datautfylling), ikke en valideringsstopp – rapportér
    // hvilke data som mangler og hvordan den re-inntas.
    if (result.candidate.status === "blocked_on_ingredients") {
      return {
        ok: true,
        message:
          `${result.candidate.lastError ?? "HOLDT TILBAKE (for lite kildebelagt data til å beregne noen skår)."}\n` +
          `  Kandidat ${candidateId} er HOLDT TILBAKE (blocked_on_ingredients) – IKKE til manuell vurdering.\n` +
          (waitsForAvailability(result.candidate)
            ? `  Den ${WAITS_FOR_AVAILABILITY}`
            : "  Dataene fylles i agentkøen. «pnpm pipeline resume-held-back» slipper den videre når de er på plass."),
      };
    }
    // Mal-uten-mengder-ruten (ADR 0163/0164): ALLE ingredienslinjer er uspesifiserte («etter smak»)/
    // garnityr, så ingen skår kan beregnes OG datautfyllingen har ingenting å fylle. Dette er en
    // «komponer selv»-/teknikk-mal, ikke et datahull – rutet til INNHOLDS-review (needs_review) med de
    // deterministiske «uklar mengde»-blockerne. Forventet, gyldig utfall (ikke en valideringsstopp).
    if (result.candidate.status === "needs_review") {
      return {
        ok: true,
        message:
          `TIL MANUELL VURDERING (needs_review): oppskriften er en «komponer selv»-/teknikk-mal – ingen\n` +
          `  ingredienslinje har en spesifisert mengde (alle er «etter smak»/garnityr), så ingen skår kan\n` +
          `  beregnes og datautfyllingen har ingenting å fylle. Kandidat ${candidateId} er rutet til\n` +
          `  vurderingsflaten med «uklar mengde»-problemer: sett mengder (set_quantity) og send til ny\n` +
          `  kjøring, eller forkast. Se ADR 0163/0164. Issues: data/pipeline/issues/${candidateId}.json.`,
      };
    }
    if (result.outcome !== "advanced" || !result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    await saveEvidenceReport(baseDir, candidateId, result.data);
    const { coveredCount, gapCount, coverage } = result.data;
    const gaps = coverage
      .filter((entry) => !entry.covered)
      .map((entry) => entry.ingredientName)
      .join(", ");
    return {
      ok: true,
      message:
        `Bevisinnsamling (ernæring) godkjent: ${coveredCount}/${coverage.length} ingredienser dekket av godkjent kilde, ${gapCount} hull.` +
        (gapCount > 0 ? `\n  Mangler ernæringskilde: ${gaps}.` : "") +
        `\n  Dekningsrapport: data/pipeline/evidence/${candidateId}.json. Kandidaten er «evidence_gathered» og venter på skåringssteget (neste byggesteg).`,
    };
  }

  // Deterministisk steg (ADR 0061): skåring – ingen svar-fil. Kjører de ratifiserte recipe@1.0.0-
  // formlene over rettens masse-løste, kildebelagte ingredienser.
  if (step === "score") {
    const recipe = await readRecipeForCalculation(baseDir, candidateId, stores);
    const result = await runScoreStep(candidate, recipe, stores);
    if (result.run) await saveRun(baseDir, result.run);
    if (!result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    await saveScores(baseDir, candidateId, result.data.scores);
    const { scores, result: scoresResult } = result.data;
    const summary = scores.length
      ? scores
          .map(
            (s) =>
              `${s.dimension} ${s.value.toFixed(0)}/100 (sikkerhet ${(s.confidence * 100).toFixed(0)} %)`,
          )
          .join(", ")
      : "ingen skår (for lite kildebelagt data)";
    if (result.outcome === "rejected") {
      return {
        ok: true,
        message: `FORKASTET av etikk-gaten (etikkskår under terskel). Arkivert. Skårer i data/pipeline/scores/${candidateId}.json.`,
      };
    }
    // Skriv forklarings-prompten for neste steg (KI-handshake).
    await writeExplainPrompt(baseDir, candidateId, recipe, scores);
    return {
      ok: true,
      message:
        `Skåring godkjent: ${summary}.` +
        `\n  Massedekning ${(scoresResult.massCoverage * 100).toFixed(0)} % (uspesifiserte/uløste mengder gir grovt estimat).` +
        `\n  Skårer: data/pipeline/scores/${candidateId}.json. Neste: forklaring.` +
        `\n  ${nextInstruction(baseDir, candidateId, "explain")}`,
    };
  }

  // Manglende svar-fil er en forventet tilstand (Routinen har ikke svart ennå) – gi veiledning i
  // stedet for ENOENT. For canonicalize (re)genereres prompten samtidig, slik at kandidater som
  // ble deduped FØR steget fantes også får prompt-filen sin her.
  const responseText = await readFile(
    workPath(baseDir, candidateId, `${step}.response.json`),
    "utf8",
  ).catch(() => undefined);
  if (responseText === undefined) {
    if (step === "canonicalize") {
      const extractForPrompt = validateOrThrow(
        ExtractedRecipe,
        JSON.parse(await readFile(workPath(baseDir, candidateId, "extract.json"), "utf8")),
        "ExtractedRecipe",
      );
      const recipeForPrompt = validateOrThrow(
        Recipe,
        JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
        "Recipe",
      );
      await writeCanonicalizePrompt(
        baseDir,
        candidateId,
        recipeForPrompt,
        extractForPrompt,
        stores,
      );
    }
    if (step === "explain") {
      if (!scoresArtifactExists(baseDir, candidateId)) {
        return {
          ok: false,
          message: `Skåre-artefakten mangler (data/pipeline/scores/${candidateId}.json). Kjør «submit --step score» på nytt.`,
        };
      }
      const recipeForPrompt = validateOrThrow(
        Recipe,
        JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
        "Recipe",
      );
      await writeExplainPrompt(
        baseDir,
        candidateId,
        recipeForPrompt,
        await loadScores(baseDir, candidateId),
      );
    }
    if (step === "equip") {
      const recipeForPrompt = validateOrThrow(
        Recipe,
        JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
        "Recipe",
      );
      await writeEquipPrompt(baseDir, candidateId, recipeForPrompt, stores);
    }
    if (step === "review") {
      if (
        !scoresArtifactExists(baseDir, candidateId) ||
        !explanationArtifactExists(baseDir, candidateId)
      ) {
        return {
          ok: false,
          message: `Skåre-/forklarings-artefakten mangler for review-steget. Kjør skåring og forklaring på nytt.`,
        };
      }
      const recipeForPrompt = validateOrThrow(
        Recipe,
        JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
        "Recipe",
      );
      await writeReviewPrompt(
        baseDir,
        candidateId,
        recipeForPrompt,
        await loadScores(baseDir, candidateId),
        await loadExplanation(baseDir, candidateId),
        stores,
      );
    }
    return {
      ok: false,
      message: `Svar-filen mangler for steget «${step}».\n  ${nextInstruction(baseDir, candidateId, step)}`,
    };
  }
  const client = echoClient(
    responseText,
    io.modelName ?? process.env.PIPELINE_MODEL_NAME ?? "claude-code-routine",
  );

  if (step === "extract") {
    const rawSourceContent = await readFile(workPath(baseDir, candidateId, "source.txt"), "utf8");
    const result = await runExtractStep(candidate, rawSourceContent, client, stores);
    if (result.run) await saveRun(baseDir, result.run);
    // Nødutgang (ADR 0134): råkilden er ikke en oppskrift → kandidaten er forkastet og arkivert.
    // Det er et FORVENTET utfall (ikke en feil å rette/forsøke på nytt), så meld det som ok.
    if (result.outcome === "rejected" && result.data) {
      return {
        ok: true,
        message:
          `FORKASTET: den samme oppskriften er forkastet før, fra en annen side.\n` +
          `  Kandidat ${candidateId} er arkivert (reason: previously_rejected). Ingen videre handling.`,
      };
    }
    if (result.outcome === "rejected") {
      return {
        ok: true,
        message:
          `FORKASTET: råkilden er ikke en komplett oppskrift (ingen ingrediensliste + fremgangsmåte).\n` +
          `  Kandidat ${candidateId} er arkivert (reason: not_a_recipe). Ingen videre handling – ` +
          `pek ev. innboksfila til en faktisk oppskriftsside.`,
      };
    }
    if (result.outcome !== "advanced" || !result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    const extractText = JSON.stringify(result.data, null, 2);
    const previousText = await readFile(workPath(baseDir, candidateId, "extract.json"), "utf8")
      .then((text) => text.trim())
      .catch(() => undefined);
    // Et svar som bygger på en annen uthenting, gjelder ikke lenger.
    if (previousText !== extractText)
      await rm(workPath(baseDir, candidateId, "standardize.response.json"), { force: true });
    await saveExtract(baseDir, candidateId, result.data, result.sourceExtract);
    await writeText(
      workPath(baseDir, candidateId, "standardize.prompt.md"),
      recipeStandardizationPrompt({
        rawRecipeText: JSON.stringify(result.data),
        sourceDescription: standardizeSourceDescription(result.candidate),
      }),
    );
    return {
      ok: true,
      message: `Ekstraksjon godkjent («${result.data.title}», ${result.data.ingredientLines.length} ingredienslinjer).\n  ${nextInstruction(baseDir, candidateId, "standardize")}`,
    };
  }

  // Forklaringssteget (KI-handshake): leser rettens skårer som grunnlag, mater svar-filen gjennom
  // generateExplanation. Avhenger ikke av extract – plasseres før extract.json-lesingen under.
  if (step === "explain") {
    const recipe = validateOrThrow(
      Recipe,
      JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
      "Recipe",
    );
    if (!scoresArtifactExists(baseDir, candidateId)) {
      return {
        ok: false,
        message: `Skåre-artefakten mangler (data/pipeline/scores/${candidateId}.json). Kjør «submit --step score» på nytt før forklaring.`,
      };
    }
    const scores = await loadScores(baseDir, candidateId);
    const result = await runExplainStep(candidate, recipe, scores, client, stores);
    if (result.run) await saveRun(baseDir, result.run);
    if (result.outcome !== "advanced" || !result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    await saveExplanation(baseDir, candidateId, result.data);
    // Skriv utstyrs-prompten for neste steg (KI-handshake).
    await writeEquipPrompt(baseDir, candidateId, recipe, stores);
    return {
      ok: true,
      message:
        `Forklaring godkjent (kort + teknisk).` +
        `\n  Forklaring: data/pipeline/explanations/${candidateId}.json. Kandidaten er «explained». Neste: utstyr.` +
        `\n  ${nextInstruction(baseDir, candidateId, "equip")}`,
    };
  }

  // Utstyrssteget (KI-handshake): leser oppskriften, mater svar-filen gjennom generateGuidedSteps.
  // Avhenger ikke av extract – plasseres før extract.json-lesingen under (som forklaringssteget).
  if (step === "equip") {
    const recipe = validateOrThrow(
      Recipe,
      JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
      "Recipe",
    );
    const result = await runEquipStep(candidate, recipe, client, stores);
    if (result.run) await saveRun(baseDir, result.run);
    if (result.outcome !== "advanced" || !result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    await saveGuidedSteps(baseDir, candidateId, result.data.result);
    // Skriv den utstyrte oppskriften tilbake (arbeidskopi + importert utkast med ny utstyrsliste).
    await writeText(
      workPath(baseDir, candidateId, "recipe.json"),
      JSON.stringify(result.data.recipe, null, 2),
    );
    await updateImportedRecipe(baseDir, result.data.recipe);
    // Skriv skeptiker-prompten for neste steg (KI-handshake) fra evidenspakken.
    await writeReviewPrompt(
      baseDir,
      candidateId,
      result.data.recipe,
      await loadScores(baseDir, candidateId),
      await loadExplanation(baseDir, candidateId),
      stores,
    );
    const { steps: guidedSteps } = result.data.result;
    const equipment = result.data.recipe.equipment;
    const unknownEquipment = unknownEquipmentNames(equipment);
    const equipmentPreview = equipment.slice(0, 6).join(", ") + (equipment.length > 6 ? ", …" : "");
    return {
      ok: true,
      message:
        `Utstyr/veiledede steg godkjent: ${guidedSteps.length} steg, ${equipment.length} utstyr (${equipmentPreview}).` +
        (unknownEquipment.length > 0
          ? `\n  Utstyr uten kategori (vises under «Annet»): ${unknownEquipment.join(", ")}. Meld typen til Dev hvis den bør ha en kategori.`
          : "") +
        (result.data.flowProblems.length > 0
          ? `\n  Rekkefølgen i stegene er ikke tatt med, og oppskriften går videre uten: ${result.data.flowProblems.join(" ")} Rett den med «pnpm pipeline set-step-flow» etterpå.`
          : "") +
        `\n  Steg: data/pipeline/steps/${candidateId}.json. Kandidaten er «equipped». Neste: skeptiker + publiseringsgate.` +
        `\n  ${nextInstruction(baseDir, candidateId, "review")}`,
    };
  }

  // Review-steget (KI-skeptiker + DETERMINISTISK publiseringsgate): leser oppskrift + skårer +
  // forklaring, mater skeptiker-svaret gjennom runReviewStep, og gaten avgjør forutsigbart om retten
  // publiseres. Avhenger ikke av extract – plasseres før extract.json-lesingen under.
  if (step === "review") {
    if (
      !scoresArtifactExists(baseDir, candidateId) ||
      !explanationArtifactExists(baseDir, candidateId)
    ) {
      return {
        ok: false,
        message: `Skåre-/forklarings-artefakten mangler for review-steget. Kjør skåring og forklaring på nytt før review.`,
      };
    }
    const recipe = validateOrThrow(
      Recipe,
      JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
      "Recipe",
    );
    const scores = await loadScores(baseDir, candidateId);
    const explanation = await loadExplanation(baseDir, candidateId);
    const result = await runReviewStep(candidate, recipe, scores, explanation, client, stores);
    if (result.run) await saveRun(baseDir, result.run);
    if (result.outcome === "returned") {
      await writeEquipPrompt(baseDir, candidateId, recipe, stores);
      const { findings = [] } = (await stores.stepRevision?.load(candidateId)) ?? {};
      return {
        ok: true,
        message:
          `STEGENE SKRIVES PÅ NYTT (én gang): kontrollen fant at fremgangsmåten er tungvint å følge. Kandidaten er «explained».` +
          findings.map((finding) => `\n  - ${finding}`).join("") +
          `\n  ${nextInstruction(baseDir, candidateId, "equip")}`,
      };
    }
    if (result.outcome !== "advanced" || !result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    await saveReview(baseDir, candidateId, {
      skepticReview: result.data.skepticReview,
      decision: result.data.decision,
    });
    const { skepticReview, decision, published } = result.data;
    const remaining = workflowFindings(skepticReview);
    // Et ferdig utkast og den andre omskrivingen endres ikke av kjøringen, så funnene må nå den som kan rette dem.
    const remainingNote =
      remaining.length > 0
        ? `\n  Arbeidsflyten bør rettes (skriv dette i PR-en):${remaining.map((finding) => `\n  - ${finding}`).join("")}`
        : "";
    if (published) {
      // Påfør skårer + status=published på oppskriftsutkastet (arbeidskopi + importert utkast).
      await writeText(
        workPath(baseDir, candidateId, "recipe.json"),
        JSON.stringify(result.data.recipe, null, 2),
      );
      await updateImportedRecipe(baseDir, result.data.recipe);
      // ADR 0157: godkjenn oppskriften for den offentlige live-katalogen (seed projiserer kun disse).
      await listPublishedRecipe(baseDir, candidate, result.data.recipe.id);
      const { readinessOf, titleOf } = loadCatalogReadiness(baseDir);
      const readiness = readinessOf(result.data.recipe.id);
      return {
        ok: true,
        message:
          `PUBLISERT: «${recipe.title}» (skeptiker: ${skepticReview.status}). Skårene er påført og status satt til «published».` +
          `\n  Review: data/pipeline/reviews/${candidateId}.json. Kandidaten er «published».` +
          (readiness.status === "waiting_for_sub_recipe"
            ? `\n  Kan ikke gjøres synlig før underoppskriften er klar: ${readiness.waitingFor.map(titleOf).join(", ")}.`
            : "") +
          remainingNote,
      };
    }
    return {
      ok: true,
      message:
        `TIL MANUELL VURDERING (needs_review): publiseringsgaten holdt retten tilbake (skeptiker: ${skepticReview.status}).` +
        `\n  Blokkere: ${decision.blockers.join(" | ")}.` +
        (decision.notes.length ? `\n  Merknader: ${decision.notes.join(" | ")}.` : "") +
        `\n  Review: data/pipeline/reviews/${candidateId}.json. Kandidaten er «needs_review».` +
        remainingNote,
    };
  }

  const extract = validateOrThrow(
    ExtractedRecipe,
    JSON.parse(await readFile(workPath(baseDir, candidateId, "extract.json"), "utf8")),
    "ExtractedRecipe",
  );

  if (step === "standardize") {
    const result = await runStandardizeStep(candidate, extract, client, stores);
    if (result.run) await saveRun(baseDir, result.run);
    if (result.outcome !== "advanced" || !result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    await writeText(
      workPath(baseDir, candidateId, "recipe.json"),
      JSON.stringify(result.data, null, 2),
    );
    // Bare steg som står i tilpasningen, er ferdig skrevet. Ellers skrives de etter reglene, som i andre oppskrifter.
    if ((await stores.adaptations?.forSource(candidate.fingerprint))?.steps)
      await saveUsedStepDraft(baseDir, candidateId, result.data);
    await writeDedupPrompt(
      baseDir,
      candidateId,
      result.data.title,
      extract.ingredientLines,
      stores,
    );
    return {
      ok: true,
      message: `Standardisering godkjent («${result.data.title}»).\n  ${nextInstruction(baseDir, candidateId, "dedup")}`,
    };
  }

  const recipe = validateOrThrow(
    Recipe,
    JSON.parse(await readFile(workPath(baseDir, candidateId, "recipe.json"), "utf8")),
    "Recipe",
  );

  if (step === "canonicalize") {
    // Ferskhetssjekk mot ingredienskorpuset (samme mønster som dedup): et svar mot et utdatert
    // korpus skal aldri aksepteres – nye utkast kan ha kommet til siden prompten ble skrevet.
    const storedCorpus = await readFile(
      workPath(baseDir, candidateId, "canonicalize.corpus.json"),
      "utf8",
    )
      .then((text) => text.trim())
      .catch(() => undefined);
    const freshCorpus = canonicalIngredientCorpus(await stores.ingredients.listCanonical());
    if (storedCorpus !== freshCorpus) {
      await writeCanonicalizePrompt(baseDir, candidateId, recipe, extract, stores);
      await rm(workPath(baseDir, candidateId, "canonicalize.response.json"), { force: true });
      return {
        ok: false,
        message: `Ingredienskorpuset har endret seg siden kanoniserings-prompten ble laget. Prompten er regenerert og det utdaterte svaret er slettet – svar på nytt.\n  ${nextInstruction(baseDir, candidateId, "canonicalize")}`,
      };
    }
    const result = await runCanonicalizeStep(candidate, { extract, recipe }, client, stores);
    if (result.run) await saveRun(baseDir, result.run);
    if (result.outcome !== "advanced" || !result.data) {
      return { ok: false, message: describeHalt(result) };
    }
    const canonicalized = {
      ...result.data.recipe,
      ingredients: withDecidedPackageWeights(
        result.data.recipe.ingredients,
        await readPreviousLines(baseDir, candidateId),
      ),
    };
    // Skriv den kanoniserte oppskriften tilbake (arbeidskopi + importert utkast).
    await writeText(
      workPath(baseDir, candidateId, "recipe.json"),
      JSON.stringify(canonicalized, null, 2),
    );
    await saveImportedRecipe(baseDir, {
      recipe: canonicalized,
      sourceIngredientLines: extract.ingredientLines,
      candidateId,
    });
    // Persistér PER-LINJE match-resultatene (merge-confidence per posisjon) så review-steget kan
    // detektere USIKRE ingrediens-matcher (ADR 0118) – avgjørelsene er ellers tapt etter dette steget.
    await saveCanonicalizations(baseDir, candidateId, result.data.lineMatches);
    const matched = result.data.result.decisions.filter(
      (decision) => decision.decision === "match_existing",
    ).length;
    const created = result.data.result.decisions.length - matched;
    return {
      ok: true,
      message:
        `Kanonisering godkjent: ${matched} matchet eksisterende ingredienser, ${created} nye utkast i data/pipeline/ingredients/. Kandidaten er «canonicalized». Neste: bevisinnsamling.` +
        `\n  ${nextInstruction(baseDir, candidateId, "evidence")}`,
    };
  }

  // Ferskhetssjekk: svaret må gjelde DAGENS korpus. Er en ny oppskrift importert siden
  // dedup-prompten ble skrevet, regenereres prompten, det utdaterte svaret slettes, og et
  // nytt svar kreves – et stale «unique» skal aldri kunne slippe et duplikat forbi.
  const storedComparables = await readFile(
    workPath(baseDir, candidateId, "dedup.comparables.json"),
    "utf8",
  )
    .then((text) => text.trim())
    .catch(() => undefined);
  const freshComparable = await stores.corpus.findComparableRecipes(
    normalizeTitleKey(recipe.title),
    extract.ingredientLines,
  );
  if (storedComparables !== canonicalComparables(freshComparable)) {
    await writeDedupPrompt(baseDir, candidateId, recipe.title, extract.ingredientLines, stores);
    await rm(workPath(baseDir, candidateId, "dedup.response.json"), { force: true });
    return {
      ok: false,
      message: `Korpuset har endret seg siden dedup-prompten ble laget. Prompten er regenerert og det utdaterte svaret er slettet – svar på nytt.\n  ${nextInstruction(baseDir, candidateId, "dedup")}`,
    };
  }
  const result = await runDedupStep(candidate, { extract, recipe }, client, stores);
  if (result.run) await saveRun(baseDir, result.run);
  if (result.outcome === "rejected") {
    return {
      ok: true,
      message: `FORKASTET som semantisk duplikat av ${result.data?.duplicateOfRecipeId ?? "?"}. Arkivert; kilden vurderes ikke på nytt.`,
    };
  }
  if (result.outcome !== "advanced") {
    return { ok: false, message: describeHalt(result) };
  }
  await clearRecipeResults(baseDir, candidateId);
  if (candidate.sourceRefetchedAt !== undefined) {
    await keepPreviousLines(baseDir, candidateId, recipe.id);
  }
  await saveImportedRecipe(baseDir, {
    recipe,
    sourceIngredientLines: extract.ingredientLines,
    candidateId,
  });
  await writeCanonicalizePrompt(baseDir, candidateId, recipe, extract, stores);
  return {
    ok: true,
    message: `IMPORTERT: «${recipe.title}» (kandidat ${candidateId}, status ${result.candidate.status}). Utkastet ligger i data/pipeline/recipes/${recipe.id}.json. Neste: kanonisering.\n  ${nextInstruction(baseDir, candidateId, "canonicalize")}`,
  };
}

/** `pipeline status`: oversikt + neste handling per kandidat. */
export async function handleStatus(baseDir: string): Promise<CliResult> {
  await ensurePipelineDirs(baseDir);
  const candidates = await listCandidates(baseDir);
  if (candidates.length === 0) {
    return {
      ok: true,
      message:
        "Ingen kandidater. Legg en JSON-fil i data/pipeline/inbox/ og kjør «pnpm pipeline start --inbox <filnavn>».",
    };
  }
  const nextBy: Record<string, string> = {
    prefiltered: "svar på extract.prompt.md → submit --step extract",
    extracted: "svar på standardize.prompt.md → submit --step standardize",
    parsed: "svar på dedup.prompt.md → submit --step dedup",
    deduped:
      "kjør acquire-gaps --candidate <id> (auto-innhent nye ingredienser), så submit --step canonicalize",
    canonicalized: "kjør submit --step evidence (deterministisk ernæringsbevis)",
    blocked_on_ingredients:
      "HOLDT TILBAKE (for tynn til noen skår, IKKE manuell review): dataene fylles i agentkøen; kjør «pnpm pipeline resume-held-back» når de er på plass (se lastError)",
    evidence_gathered: "kjør submit --step score (deterministisk skåring)",
    scored: "svar på explain.prompt.md → submit --step explain",
    explained: "svar på equip.prompt.md → submit --step equip",
    equipped: "svar på review.prompt.md → submit --step review",
    reviewed: "-",
    published: "publisert ✓ (ferdig)",
    needs_review: "manuell vurdering kreves (se review-artefakten)",
    rejected: "-",
  };
  const lines = candidates.map((candidate) => {
    const isWaiting = waitsForAvailability(candidate);
    const next = isWaiting ? WAITS_FOR_AVAILABILITY : (nextBy[candidate.status] ?? "-");
    const { lastError } = candidate;
    const error = lastError
      ? ` [lastError: ${isWaiting ? lastError : lastError.slice(0, 120)}]`
      : "";
    return `- ${candidate.id} | ${candidate.status} | ${candidate.sourceUrl}${error}\n    neste: ${next}`;
  });
  return { ok: true, message: ["Kandidater:", ...lines].join("\n") };
}

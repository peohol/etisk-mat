import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  Explanation,
  Ingredient,
  PublicationDecision,
  Recipe,
  CanonicalizationLineMatch,
  RecipeCandidate,
  RecipeEvidenceGatheringResult,
  RecipeStepGenerationResult,
  RejectedCandidate,
  ReviewAgentInstruction,
  ReviewIssue,
  Score,
  SkepticReview,
  StepDraft,
  ExtractedRecipe,
  normalizeSourceUrlKey,
  AvailabilityRegister,
  RecipeAdaptation,
  AttributeProvenance,
  EvidenceItem,
  ProvenanceRun,
  type ScoreDimension,
  type SourceRecord,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import type { CanonicalIngredientCandidate, RecipeDedupExistingRecipe } from "@etisk-mat/prompts";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  pipelineEnvironmentEvidenceByIngredientId,
  pipelineWelfareEvidenceByIngredientId,
} from "@etisk-mat/impact";
import type { PipelineStores } from "./steps";

/**
 * Fil-baserte porter for pipeline-CLI-en (ADR 0053): kandidatkøen bor som JSON-filer under
 * `data/pipeline/` i repoet, slik at en Claude Code-Routine kan kjøre stegene og levere
 * resultatet som en PR – uten database eller API-nøkkel. Supabase-stores kan erstatte disse
 * senere uten å endre stegene (samme porter).
 *
 * Katalogstruktur under basiskatalogen:
 *   inbox/      innkommende råkilder (JSON: sourceRecordId, sourceUrl, rawSourceContent, …)
 *   candidates/ én JSON-fil per kandidat (RecipeCandidate, oppdateres ved hver statusendring)
 *   rejected/   forkastningsarkivet (RejectedCandidate)
 *   runs/       ProvenanceRun per modellsteg
 *   work/<id>/  arbeidsfiler per kandidat (prompt-/svar-filer + validerte artefakter)
 *   recipes/    importerte oppskriftsutkast (komposit med kilde-ingredienslinjer for dedup)
 */

export const PIPELINE_SUBDIRS = [
  "inbox",
  "candidates",
  "rejected",
  "runs",
  "work",
  "recipes",
  "ingredients",
  "evidence",
  "mass-facts",
  "scores",
  "explanations",
  "steps",
  "step-drafts",
  "adaptations",
  "own-recipes",
  "reviews",
  "issues",
  "instructions",
  "canonicalizations",
] as const;

/** Registeret over tilgjengelighet ligger ved siden av pipelinen, som mengdene (`data/quantities/`). */
const availabilityPath = (baseDir: string): string =>
  path.join(baseDir, "..", "availability", "ingredients.json");

export async function loadAvailability(baseDir: string): Promise<AvailabilityRegister | undefined> {
  const file = availabilityPath(baseDir);
  return existsSync(file)
    ? validateOrThrow(AvailabilityRegister, await readJson(file), "AvailabilityRegister")
    : undefined;
}

export const saveAvailability = (baseDir: string, register: AvailabilityRegister): Promise<void> =>
  writeJson(availabilityPath(baseDir), register);

/** Tilpasningene til norske varer, nøklet på fingeravtrykket til siden de gjelder (ADR 20270102-vftf). */
export async function loadAdaptations(baseDir: string): Promise<Map<string, RecipeAdaptation>> {
  const loaded = new Map<string, RecipeAdaptation>();
  for (const file of await listJsonFiles(path.join(baseDir, "adaptations"))) {
    const parsed = RecipeAdaptation.safeParse(await readJson(file));
    if (!parsed.success) {
      const problems = parsed.error.issues.map(
        ({ path, message }) => `${path.join(".")}: ${message}`,
      );
      throw new Error(`${path.basename(file)}: ${problems.join(" ")}`);
    }
    const key = normalizeSourceUrlKey(parsed.data.sourceUrl);
    if (loaded.has(key)) throw new Error(`To tilpasninger gjelder ${parsed.data.sourceUrl}.`);
    loaded.set(key, parsed.data);
  }
  return loaded;
}

const extractFile = (baseDir: string, candidateId: string, name: string): string => {
  assertSafePathSegment(candidateId, "candidateId");
  return path.join(baseDir, "work", candidateId, name);
};

/**
 * Lagrer uthentingen de neste stegene bygger på. Er den tilpasset, ligger kildens egen ved siden av, så tilpasningen kan
 * rettes og legges inn på nytt.
 */
export async function saveExtract(
  baseDir: string,
  candidateId: string,
  extract: ExtractedRecipe,
  sourceExtract?: ExtractedRecipe,
): Promise<void> {
  await writeJson(extractFile(baseDir, candidateId, "extract.json"), extract);
  const source = extractFile(baseDir, candidateId, "extract.source.json");
  if (sourceExtract) await writeJson(source, sourceExtract);
  else await rm(source, { force: true });
}

/** Uthentingen slik kilden er, uten tilpasninger. */
export async function loadSourceExtract(
  baseDir: string,
  candidateId: string,
): Promise<ExtractedRecipe | undefined> {
  const file = ["extract.source.json", "extract.json"]
    .map((name) => extractFile(baseDir, candidateId, name))
    .find(existsSync);
  return file === undefined
    ? undefined
    : validateOrThrow(ExtractedRecipe, await readJson(file), "ExtractedRecipe");
}

/** Kildens ingredienslinjer, også når oppskriften stoppet rett etter uthentingen og bare agentens svar er lagret. */
export async function loadSubmittedIngredientLines(
  baseDir: string,
  candidateId: string,
): Promise<string[] | undefined> {
  const saved = await loadSourceExtract(baseDir, candidateId);
  if (saved) return saved.ingredientLines;
  const response = extractFile(baseDir, candidateId, "extract.response.json");
  const parsed = existsSync(response)
    ? ExtractedRecipe.safeParse(await readJson(response))
    : undefined;
  return parsed?.success ? parsed.data.ingredientLines : undefined;
}

/** Importert oppskriftsutkast + kilde-ingredienslinjene (trengs som navnegrunnlag for dedup). */
export interface ImportedRecipeFile {
  recipe: Recipe;
  sourceIngredientLines: string[];
  candidateId: string;
}

function candidatePath(baseDir: string, id: string): string {
  return path.join(baseDir, "candidates", `${id}.json`);
}

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function readJson(filePath: string): Promise<unknown> {
  const text = await readFile(filePath, "utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Ugyldig JSON i ${filePath}: ${message}`);
  }
}

async function listJsonFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir);
    return entries
      .filter((entry) => entry.endsWith(".json"))
      .sort()
      .map((entry) => path.join(dir, entry));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function ensurePipelineDirs(baseDir: string): Promise<void> {
  for (const sub of PIPELINE_SUBDIRS) {
    await mkdir(path.join(baseDir, sub), { recursive: true });
  }
}

export async function loadCandidate(baseDir: string, id: string): Promise<RecipeCandidate> {
  return validateOrThrow(
    RecipeCandidate,
    await readJson(candidatePath(baseDir, id)),
    "RecipeCandidate",
  );
}

export async function listCandidates(baseDir: string): Promise<RecipeCandidate[]> {
  const files = await listJsonFiles(path.join(baseDir, "candidates"));
  const candidates: RecipeCandidate[] = [];
  for (const file of files) {
    candidates.push(validateOrThrow(RecipeCandidate, await readJson(file), "RecipeCandidate"));
  }
  return candidates;
}

export async function listRejectedCandidates(baseDir: string): Promise<RejectedCandidate[]> {
  const rejected: RejectedCandidate[] = [];
  for (const file of await listJsonFiles(path.join(baseDir, "rejected"))) {
    rejected.push(validateOrThrow(RejectedCandidate, await readJson(file), "RejectedCandidate"));
  }
  return rejected;
}

/** Sporet av ett modellsteg, eller `undefined` når det ikke er lagret (de eldste kjøringene). */
export async function loadRun(baseDir: string, id: string): Promise<ProvenanceRun | undefined> {
  assertSafePathSegment(id, "runId");
  const file = path.join(baseDir, "runs", `${id}.json`);
  return existsSync(file)
    ? validateOrThrow(ProvenanceRun, await readJson(file), "ProvenanceRun")
    : undefined;
}

export async function saveRun(baseDir: string, run: ProvenanceRun): Promise<void> {
  await writeJson(path.join(baseDir, "runs", `${run.id}.json`), run);
}

export async function saveImportedRecipe(
  baseDir: string,
  imported: ImportedRecipeFile,
): Promise<void> {
  validateOrThrow(Recipe, imported.recipe, "Recipe");
  assertSafePathSegment(imported.recipe.id, "recipe.id");
  await writeJson(path.join(baseDir, "recipes", `${imported.recipe.id}.json`), imported);
}

/** Lagrer fagagent-stegets dekningsrapport (ADR 0057), nøklet på kandidat-id. */
export async function saveEvidenceReport(
  baseDir: string,
  candidateId: string,
  result: RecipeEvidenceGatheringResult,
): Promise<void> {
  validateOrThrow(RecipeEvidenceGatheringResult, result, "RecipeEvidenceGatheringResult");
  await writeJson(path.join(baseDir, "evidence", `${candidateId}.json`), result);
}

/** Lagrer skåringssteget (ADR 0061): rettens skårer, nøklet på kandidat-id. */
export async function saveScores(
  baseDir: string,
  candidateId: string,
  scores: Score[],
): Promise<void> {
  for (const score of scores) validateOrThrow(Score, score, "Score");
  await writeJson(path.join(baseDir, "scores", `${candidateId}.json`), { candidateId, scores });
}

/** Finnes skåre-artefakten for kandidaten? (Skiller «mangler» fra «finnes med tom liste».) */
export function scoresArtifactExists(baseDir: string, candidateId: string): boolean {
  return existsSync(path.join(baseDir, "scores", `${candidateId}.json`));
}

/**
 * Lagrer kanoniseringssteget (ADR 0056/0118): PER-LINJE match-resultatene (merge-confidence per
 * oppskriftslinje, nøklet på posisjon), nøklet på kandidat-id. Brukes av review-steget til å detektere
 * USIKRE ingrediens-matcher (`uncertain_ingredient_match`) med eksakt linje-attribusjon.
 */
export async function saveCanonicalizations(
  baseDir: string,
  candidateId: string,
  lineMatches: CanonicalizationLineMatch[],
): Promise<void> {
  for (const match of lineMatches)
    validateOrThrow(CanonicalizationLineMatch, match, "CanonicalizationLineMatch");
  await writeJson(path.join(baseDir, "canonicalizations", `${candidateId}.json`), {
    candidateId,
    lineMatches,
  });
}

/**
 * Leser kanoniseringens per-linje match-resultater for en kandidat (tom liste hvis intet artefakt finnes –
 * f.eks. eldre kandidater fra før artefaktet ble innført). Robust: validerer mot domeneskjemaet.
 */
export async function loadCanonicalizations(
  baseDir: string,
  candidateId: string,
): Promise<CanonicalizationLineMatch[]> {
  const file = path.join(baseDir, "canonicalizations", `${candidateId}.json`);
  if (!existsSync(file)) return [];
  const raw = (await readJson(file)) as { lineMatches?: unknown };
  const list = Array.isArray(raw.lineMatches) ? raw.lineMatches : [];
  return list.map((match) =>
    validateOrThrow(CanonicalizationLineMatch, match, "CanonicalizationLineMatch"),
  );
}

/**
 * Leser rettens skårer (skåringssteget). KASTER hvis artefakten mangler – en `scored` kandidat skal
 * alltid ha en skåre-fil, så en manglende fil er en feiltilstand (crash/avbrutt skriving), IKKE
 * «ingen skår» (Codex P2). En eksplisitt lagret `scores: []` er derimot gyldig (tom vurdering).
 */
export async function loadScores(baseDir: string, candidateId: string): Promise<Score[]> {
  const file = path.join(baseDir, "scores", `${candidateId}.json`);
  if (!existsSync(file)) {
    throw new Error(
      `Skåre-artefakten mangler (data/pipeline/scores/${candidateId}.json). Kjør «submit --step score» på nytt.`,
    );
  }
  const raw = (await readJson(file)) as { scores?: unknown };
  const list = Array.isArray(raw.scores) ? raw.scores : [];
  return list.map((score) => validateOrThrow(Score, score, "Score"));
}

/** Lagrer review-issues (ADR 0102) for en kandidat, nøklet på kandidat-id. */
export async function saveReviewIssues(
  baseDir: string,
  candidateId: string,
  issues: ReviewIssue[],
): Promise<void> {
  for (const issue of issues) validateOrThrow(ReviewIssue, issue, "ReviewIssue");
  await writeJson(path.join(baseDir, "issues", `${candidateId}.json`), { candidateId, issues });
}

/** Leser review-issues for en kandidat (tom liste hvis ingen artefakt). */
export async function loadReviewIssues(
  baseDir: string,
  candidateId: string,
): Promise<ReviewIssue[]> {
  const file = path.join(baseDir, "issues", `${candidateId}.json`);
  if (!existsSync(file)) return [];
  const raw = (await readJson(file)) as { issues?: unknown };
  const list = Array.isArray(raw.issues) ? raw.issues : [];
  return list.map((issue) => validateOrThrow(ReviewIssue, issue, "ReviewIssue"));
}

/**
 * Lagrer admin-beskjedene til neste kjøring (ADR 0160) for en kandidat, nøklet på kandidat-id.
 * Materialiseres av `apply-review-issues` fra resolusjonenes `notes`; KI-stegene (utstyr/veiledede
 * steg + skeptiker) leser dem og fletter dem inn i promptene. En TOM liste SLETTER artefaktet, slik
 * at utdaterte beskjeder ikke blir hengende igjen når nyere resolusjoner ikke lenger har notater.
 */
export async function saveAdminInstructions(
  baseDir: string,
  candidateId: string,
  instructions: ReviewAgentInstruction[],
): Promise<void> {
  const file = path.join(baseDir, "instructions", `${candidateId}.json`);
  if (instructions.length === 0) {
    if (existsSync(file)) await rm(file);
    return;
  }
  for (const item of instructions)
    validateOrThrow(ReviewAgentInstruction, item, "ReviewAgentInstruction");
  await writeJson(file, { candidateId, instructions });
}

/** Leser admin-beskjedene til neste kjøring (ADR 0160) for en kandidat (tom liste uten artefakt). */
export async function loadAdminInstructions(
  baseDir: string,
  candidateId: string,
): Promise<ReviewAgentInstruction[]> {
  const file = path.join(baseDir, "instructions", `${candidateId}.json`);
  if (!existsSync(file)) return [];
  const raw = (await readJson(file)) as { instructions?: unknown };
  const list = Array.isArray(raw.instructions) ? raw.instructions : [];
  return list.map((item) =>
    validateOrThrow(ReviewAgentInstruction, item, "ReviewAgentInstruction"),
  );
}

/**
 * Trygt fil-navnsegment? Avviser sti-separatorer, null-byte og tomme id-er, så en crafted `ingredientId`
 * («../../x») IKKE kan skrive/lese utenfor `admin-evidence/` (sti-traversering). Code-review-funn, ADR 0113.
 */
function isSafePathSegment(value: string): boolean {
  return value.length > 0 && !/[/\\\0]/.test(value);
}

/**
 * Som {@link isSafePathSegment}, men KASTER for et utrygt segment – for SKRIVE-sinks der id-en kommer
 * fra modell-/agent-output (f.eks. `recipe.id`/`ingredient.id`). `Id`-skjemaet er kun `string.min(1)`,
 * så en prompt-injeksjon kan i prinsippet be modellen emittere `"id": "../../.."`; da skal pipeline
 * feile høylytt (fail-closed) i stedet for å skrive filen utenfor artefaktmappa. Sikkerhetsgjennomgang.
 */
function assertSafePathSegment(value: string, label: string): void {
  if (!isSafePathSegment(value)) {
    throw new Error(
      `Utrygt ${label} som filnavn (mulig sti-traversering): ${JSON.stringify(value)}`,
    );
  }
}

/** Leser admin-innlagte bevis (enter_data, ADR 0113) for én ingrediens (tom liste hvis ingen artefakt). */
export async function loadAdminEvidence(
  baseDir: string,
  ingredientId: string,
): Promise<EvidenceItem[]> {
  if (!isSafePathSegment(ingredientId)) return [];
  const file = path.join(baseDir, "admin-evidence", `${ingredientId}.json`);
  if (!existsSync(file)) return [];
  const raw = (await readJson(file)) as { evidence?: unknown };
  const list = Array.isArray(raw.evidence) ? raw.evidence : [];
  return list.map((item) => validateOrThrow(EvidenceItem, item, "EvidenceItem"));
}

/**
 * Admin-innlagte bevis for én ingrediens + dimensjon – brukes til å union-e inn i bevis-oppslagene.
 * Filtrerer på subjectType/subjectId (som base-oppslagene), ikke bare dimensjon, så et ev. feilnøklet
 * bevis ikke lekker inn for feil subjekt.
 */
export async function loadAdminEvidenceFor(
  baseDir: string,
  ingredientId: string,
  dimension: ScoreDimension,
): Promise<EvidenceItem[]> {
  return (await loadAdminEvidence(baseDir, ingredientId)).filter(
    (item) =>
      item.subjectType === "ingredient" &&
      item.subjectId === ingredientId &&
      item.dimension === dimension,
  );
}

/**
 * Lagrer admin-innlagte bevis (enter_data, ADR 0113), gruppert per ingrediens og UPSERTET på `id`
 * (deterministiske id-er ⇒ re-anvending erstatter, dupliserer ikke). Validerer hvert bevis først, og
 * hopper over bevis med usikkert/sti-utrygt subjectId (sti-traversering).
 */
export async function saveAdminEvidence(
  baseDir: string,
  evidence: readonly EvidenceItem[],
): Promise<void> {
  const byIngredient = new Map<string, EvidenceItem[]>();
  for (const item of evidence) {
    validateOrThrow(EvidenceItem, item, "EvidenceItem");
    if (item.subjectId === undefined || !isSafePathSegment(item.subjectId)) continue;
    const list = byIngredient.get(item.subjectId) ?? [];
    list.push(item);
    byIngredient.set(item.subjectId, list);
  }
  for (const [ingredientId, items] of byIngredient) {
    const merged = new Map((await loadAdminEvidence(baseDir, ingredientId)).map((e) => [e.id, e]));
    for (const item of items) merged.set(item.id, item);
    await writeJson(path.join(baseDir, "admin-evidence", `${ingredientId}.json`), {
      evidence: [...merged.values()],
    });
  }
}

/** Lagrer forklaringssteget (ADR 0063): rettens forklaring, nøklet på kandidat-id. */
export async function saveExplanation(
  baseDir: string,
  candidateId: string,
  explanation: Explanation,
): Promise<void> {
  validateOrThrow(Explanation, explanation, "Explanation");
  await writeJson(path.join(baseDir, "explanations", `${candidateId}.json`), {
    candidateId,
    explanation,
  });
}

/** Finnes forklarings-artefakten for kandidaten? (Guard for review-steget.) */
export function explanationArtifactExists(baseDir: string, candidateId: string): boolean {
  return existsSync(path.join(baseDir, "explanations", `${candidateId}.json`));
}

/**
 * Leser rettens forklaring (forklaringssteget). KASTER hvis artefakten mangler – en `explained`/
 * `equipped` kandidat skal alltid ha en forklarings-fil, så en manglende fil er en feiltilstand
 * (samme robusthet som `loadScores`).
 */
export async function loadExplanation(baseDir: string, candidateId: string): Promise<Explanation> {
  const file = path.join(baseDir, "explanations", `${candidateId}.json`);
  if (!existsSync(file)) {
    throw new Error(
      `Forklarings-artefakten mangler (data/pipeline/explanations/${candidateId}.json). Kjør «submit --step explain» på nytt.`,
    );
  }
  const raw = (await readJson(file)) as { explanation?: unknown };
  return validateOrThrow(Explanation, raw.explanation, "Explanation");
}

/**
 * Lagrer review-steget (ADR 0065): skeptiker-resultatet + den deterministiske publiserings-
 * beslutningen, nøklet på kandidat-id.
 */
export async function saveReview(
  baseDir: string,
  candidateId: string,
  review: { skepticReview: SkepticReview; decision: PublicationDecision },
): Promise<void> {
  validateOrThrow(SkepticReview, review.skepticReview, "SkepticReview");
  validateOrThrow(PublicationDecision, review.decision, "PublicationDecision");
  await writeJson(path.join(baseDir, "reviews", `${candidateId}.json`), { candidateId, ...review });
}

/** Lagrer utstyrssteget (ADR 0064): rettens strukturerte, veiledede steg, nøklet på kandidat-id. */
export async function saveGuidedSteps(
  baseDir: string,
  candidateId: string,
  result: RecipeStepGenerationResult,
): Promise<void> {
  validateOrThrow(RecipeStepGenerationResult, result, "RecipeStepGenerationResult");
  await writeJson(path.join(baseDir, "steps", `${candidateId}.json`), { candidateId, result });
}

/**
 * Oppdaterer et lagret oppskriftsutkast (recipes/<id>.json) med en ny `recipe` (f.eks. etter
 * utstyrssteget oppdaterte `equipment`). Bevarer kilde-ingredienslinjene og kandidat-id-en, som
 * senere steg (dedup-grunnlag) og arkivet er avhengige av.
 */
export async function updateImportedRecipe(baseDir: string, recipe: Recipe): Promise<void> {
  assertSafePathSegment(recipe.id, "recipe.id");
  const file = path.join(baseDir, "recipes", `${recipe.id}.json`);
  const raw = (await readJson(file)) as ImportedRecipeFile;
  await writeJson(file, {
    recipe: validateOrThrow(Recipe, recipe, "Recipe"),
    sourceIngredientLines: Array.isArray(raw.sourceIngredientLines)
      ? raw.sourceIngredientLines.map(String)
      : [],
    candidateId: String(raw.candidateId ?? ""),
  });
}

/**
 * Skriver kandidatens ARBEIDSKOPI av oppskriften (`work/<id>/recipe.json`) – den UVALGTE (rå) `Recipe`
 * pipeline-stegene (bevis/skåring/forklaring/utstyr/review) faktisk leser. Det importerte utkastet
 * (`recipes/<recipeId>.json`) er fasiten som publiseres, men stegene arbeider på arbeidskopien, så de
 * to MÅ holdes i takt når oppskriften endres utenfor et vanlig steg (f.eks. `apply-review-issues` som
 * legger inn admins `set_quantity`/`choose_match`/`link_subrecipe`): uten dette ville en requeue re-
 * skåret den UTDATERTE arbeidskopien. Skrives KUN når arbeidsmappa finnes (kandidaten er reell).
 */
export async function saveWorkRecipe(
  baseDir: string,
  candidateId: string,
  recipe: Recipe,
): Promise<void> {
  const dir = path.join(baseDir, "work", candidateId);
  if (!existsSync(dir)) return;
  await writeJson(path.join(dir, "recipe.json"), validateOrThrow(Recipe, recipe, "Recipe"));
}

/**
 * Lagrer oppskriften i utkastet og arbeidskopien samtidig. Brukes når oppskriften endres utenfor et vanlig
 * steg, slik at neste kjøring bygger på den samme oppskriften (#798).
 */
export async function saveRecipeAndWorkCopy(
  baseDir: string,
  candidateId: string,
  recipe: Recipe,
): Promise<void> {
  await updateImportedRecipe(baseDir, recipe);
  await saveWorkRecipe(baseDir, candidateId, recipe);
}

/**
 * Gjør arbeidskopien lik oppskriften i `recipes/`, som er fasiten. Kalles før en ferdig oppskrift skåres på
 * nytt: ellers går rettelser som bare er gjort i oppskriften, tapt når arbeidskopien skrives tilbake (#798).
 */
export async function resetWorkCopyFromRecipe(baseDir: string, candidateId: string): Promise<void> {
  const imported = (await listImportedRecipes(baseDir)).find(
    (entry) => entry.candidateId === candidateId,
  );
  if (imported) await saveWorkRecipe(baseDir, candidateId, imported.recipe);
}

/** Utkastet fremgangsmåten sist ble hentet fra. Det flyttes hit når kjøringen har brukt det. */
export const usedStepDraftPath = (baseDir: string, candidateId: string): string => {
  assertSafePathSegment(candidateId, "candidateId");
  return path.join(baseDir, "work", candidateId, "step-draft.json");
};

/** Merker teksten i stegene som ferdig skrevet, så utstyrssteget bruker den ordrett. */
export async function saveUsedStepDraft(
  baseDir: string,
  candidateId: string,
  recipe: Pick<Recipe, "id" | "steps">,
): Promise<void> {
  const draft = validateOrThrow(
    StepDraft,
    { recipeId: recipe.id, steps: recipe.steps },
    "StepDraft",
  );
  await writeJson(usedStepDraftPath(baseDir, candidateId), draft);
}

/** Funnene stegene sist ble skrevet på nytt etter (ADR 20261231-h4rj). Ligger den der, er den ene omskrivingen brukt. */
const stepRevisionPath = (baseDir: string, candidateId: string): string => {
  assertSafePathSegment(candidateId, "candidateId");
  return path.join(baseDir, "work", candidateId, "step-revision.json");
};

const StepRevisionFile = z.object({
  previousSteps: z.array(z.string().min(1)),
  findings: z.array(z.string().min(1)).min(1),
});

/** Kandidatens arbeidskopi av oppskriften (`work/<id>/recipe.json`), eller `undefined` uten fil. */
export async function loadWorkRecipe(
  baseDir: string,
  candidateId: string,
): Promise<Recipe | undefined> {
  assertSafePathSegment(candidateId, "candidateId");
  const file = path.join(baseDir, "work", candidateId, "recipe.json");
  if (!existsSync(file)) return undefined;
  return validateOrThrow(Recipe, await readJson(file), "Recipe");
}

/**
 * Filnavnet for live-katalog-allowlisten (ADR 0157). Speilet i repository-seeden
 * (`publishedCorpusSeed.ts`, `LIVE_CATALOG_ALLOWLIST_FILE`) som LESER den.
 */
export const LIVE_CATALOG_ALLOWLIST_FILE = "live-catalog-allowlist.json";

interface LiveCatalogAllowlistFile {
  description?: string;
  recipeIds: string[];
}

const DEFAULT_ALLOWLIST_DESCRIPTION =
  "Oppskrifter godkjent for den OFFENTLIGE katalogen (live). Kun oppskrifter oppført her " +
  "projiseres til databasen av seed:published-corpus (ADR 0157). Pipelinen legger til en oppskrift " +
  "her når den publiseres. Tom liste = tom offentlig katalog.";

/**
 * Legger en NYPUBLISERT oppskrift til live-katalog-allowlisten (ADR 0157), slik at
 * `seed:published-corpus` projiserer den til den offentlige katalogen. Idempotent: er id-en alt der,
 * skrives ingenting. Bevarer eksisterende beskrivelse; listen holdes sortert og deduplisert.
 *
 * Merk: eldre, pre-nullstillings-oppskrifter i køen kommer ALDRI hit av seg selv – kun oppskrifter
 * som faktisk går gjennom publiseringssteget legges til. Det er nettopp dette som hindrer at
 * spøkelses-oppskrifter (publisert før 2026-07-03) gjenoppstår ved en seed-kjøring.
 */
export async function appendToLiveCatalogAllowlist(
  baseDir: string,
  recipeId: string,
): Promise<void> {
  await updateLiveCatalogAllowlist(baseDir, (ids) => ids.add(recipeId));
}

/** Tar en oppskrift ut av lista, så ingen kjøring kan gjøre den synlig igjen. */
export async function removeFromLiveCatalogAllowlist(
  baseDir: string,
  recipeId: string,
): Promise<void> {
  await updateLiveCatalogAllowlist(baseDir, (ids) => ids.delete(recipeId));
}

async function updateLiveCatalogAllowlist(
  baseDir: string,
  change: (ids: Set<string>) => void,
): Promise<void> {
  const file = path.join(baseDir, LIVE_CATALOG_ALLOWLIST_FILE);
  let description = DEFAULT_ALLOWLIST_DESCRIPTION;
  const ids = new Set<string>();
  if (existsSync(file)) {
    const raw = (await readJson(file)) as Partial<LiveCatalogAllowlistFile>;
    if (typeof raw.description === "string") description = raw.description;
    if (Array.isArray(raw.recipeIds)) {
      for (const id of raw.recipeIds) if (typeof id === "string") ids.add(id);
    }
  }
  const before = ids.size;
  change(ids);
  if (ids.size === before) return;
  await writeJson(file, {
    description,
    recipeIds: [...ids].sort(),
  } satisfies LiveCatalogAllowlistFile);
}

/**
 * Fører opp en oppskrift som er sluppet gjennom kontrollen, i den offentlige katalogen. Unntaket er en ferdig
 * oppskrift som bare er regnet ut på nytt: den beholder plassen den hadde på eller utenfor lista (ADR 0157).
 * `candidate` er kandidaten slik den var FØR den ble publisert.
 */
export async function listPublishedRecipe(
  baseDir: string,
  candidate: Pick<RecipeCandidate, "keepsCatalogPlacement">,
  recipeId: string,
): Promise<void> {
  if (!candidate.keepsCatalogPlacement) await appendToLiveCatalogAllowlist(baseDir, recipeId);
}

/** Alle ingrediens-utkast i fil-køen (ingredients/) som fulle, validerte Ingredient-objekter. */
export async function listIngredientDrafts(baseDir: string): Promise<Ingredient[]> {
  const drafts: Ingredient[] = [];
  for (const file of await listJsonFiles(path.join(baseDir, "ingredients"))) {
    drafts.push(validateOrThrow(Ingredient, await readJson(file), "Ingredient"));
  }
  return drafts;
}

/** Sletter et ingrediens-utkast (apply-reviews: sammenslått/avvist). True hvis en fil ble fjernet. */
export async function deleteIngredientDraft(
  baseDir: string,
  ingredientId: string,
): Promise<boolean> {
  const file = path.join(baseDir, "ingredients", `${ingredientId}.json`);
  if (!existsSync(file)) return false;
  await rm(file);
  return true;
}

/** De nedstrøms KI-svarfilene en kandidat kan ha igjen fra et tidligere gjennomløp. */
const DOWNSTREAM_RESPONSE_STEPS = ["explain", "equip", "review"] as const;

/**
 * Sletter de nedstrøms KI-svarfilene (explain/equip/review) for en kandidat. Brukes ved
 * oppdaterings-re-inntak (ADR 0068): gamle svar ble laget mot DE FORRIGE skårene, og siden `submit`
 * godtar en svar-fil når den finnes, ville de ellers blitt gjenbrukt mot et nytt grunnlag. Å slette
 * dem tvinger friske svar mot de regenererte promptene. Returnerer hvilke filer som ble fjernet.
 */
export async function clearDownstreamResponses(
  baseDir: string,
  candidateId: string,
  steps: readonly (typeof DOWNSTREAM_RESPONSE_STEPS)[number][] = DOWNSTREAM_RESPONSE_STEPS,
): Promise<string[]> {
  const cleared: string[] = [];
  // Nye steg er et nytt utgangspunkt, så funnene om de forrige gjelder ikke lenger.
  if (steps.includes("equip")) await rm(stepRevisionPath(baseDir, candidateId), { force: true });
  for (const step of steps) {
    const file = path.join(baseDir, "work", candidateId, `${step}.response.json`);
    if (existsSync(file)) {
      await rm(file);
      cleared.push(`${step}.response.json`);
    }
  }
  return cleared;
}

/** Mappene med resultatene av stegene etter at oppskriften er lagret: én fil per kandidat. */
const RECIPE_RESULT_SUBDIRS = [
  "canonicalizations",
  "evidence",
  "scores",
  "explanations",
  "steps",
  "reviews",
  "issues",
  "instructions",
] as const satisfies readonly (typeof PIPELINE_SUBDIRS)[number][];

/**
 * Sletter resultatene som hører til den forrige versjonen av oppskriften. Kalles idet en ny versjon lagres,
 * så skår, steg og problemer aldri blandes mellom to versjoner. En ny kandidat har ingen.
 */
export async function clearRecipeResults(baseDir: string, candidateId: string): Promise<void> {
  assertSafePathSegment(candidateId, "candidateId");
  for (const subdir of RECIPE_RESULT_SUBDIRS) {
    await rm(path.join(baseDir, subdir, `${candidateId}.json`), { force: true });
  }
}

/** Sletter arbeidsfilene (prompter, svar og mellomresultater), så ingen gamle svar brukes på en ny kildetekst. */
export async function clearWorkFiles(baseDir: string, candidateId: string): Promise<void> {
  assertSafePathSegment(candidateId, "candidateId");
  await rm(path.join(baseDir, "work", candidateId), { recursive: true, force: true });
}

export async function listImportedRecipes(baseDir: string): Promise<ImportedRecipeFile[]> {
  const files = await listJsonFiles(path.join(baseDir, "recipes"));
  const imported: ImportedRecipeFile[] = [];
  for (const file of files) {
    const raw = (await readJson(file)) as ImportedRecipeFile;
    imported.push({
      recipe: validateOrThrow(Recipe, raw.recipe, "Recipe"),
      sourceIngredientLines: Array.isArray(raw.sourceIngredientLines)
        ? raw.sourceIngredientLines.map(String)
        : [],
      candidateId: String(raw.candidateId ?? ""),
    });
  }
  return imported;
}

export interface FilePipelineStoreOptions {
  /** Kandidaten det arbeides med: verken «sett før» eller en annen oppskrift å sammenligne seg med. */
  excludeCandidateId?: string;
  /** Kilderegister-overstyring for tester. Default: det delte registeret (@etisk-mat/sources). */
  sourceRecords?: SourceRecord[];
  /** Basis-ingredienskorpus-overstyring for tester. Default: Matvaretabellen-importen. */
  canonicalIngredients?: CanonicalIngredientCandidate[];
  /** Ernæringsbevis-overstyring for tester. Default: Matvaretabellen-importens EvidenceItem-er. */
  nutritionEvidence?: EvidenceItem[];
  /** Miljøbevis-overstyring for tester. Default: @etisk-mat/impact (P&N/AGRIBALYSE/DeDuCE). */
  environmentEvidence?: EvidenceItem[];
  /** Dyrevelferdsbevis-overstyring for tester. Default: @etisk-mat/impact (melkeku-rubrikk). */
  welfareEvidence?: EvidenceItem[];
  /**
   * Prisbevis-overstyring for tester (dimensjon price, NOK). Ingen default-priskilde i fil-pipelinen
   * ennå (SSB/Kassalapp er ikke koblet på her) – uten denne returnerer `priceFor` tom, og
   * `missing_price`-deteksjonen holder seg i ro («source-active»-gaten, ADR 0111).
   */
  priceEvidence?: EvidenceItem[];
  now?: () => Date;
  createId?: () => string;
}

/** Lager fil-baserte porter for steg-funksjonene. */
export function createFilePipelineStores(
  baseDir: string,
  options: FilePipelineStoreOptions = {},
): PipelineStores {
  return {
    candidates: {
      save: async (candidate) => {
        await writeJson(candidatePath(baseDir, candidate.id), candidate);
      },
    },
    rejected: {
      existsByFingerprint: async (fingerprint) =>
        (await listRejectedCandidates(baseDir)).some(
          (rejected) => rejected.fingerprint === fingerprint,
        ),
      list: () => listRejectedCandidates(baseDir),
      save: async (rejected) => {
        await writeJson(path.join(baseDir, "rejected", `${rejected.id}.json`), rejected);
      },
    },
    ingredients: {
      // Kanonisk korpus = plattformens kildebaserte ingredienser (Matvaretabellen-importen) +
      // tidligere pipeline-utkast i ingredients/. Eksempeldata (@etisk-mat/example-data) er
      // BEVISST utelatt: reelle importer skal ikke bindes til placeholder-id-er (ADR 0056).
      listCanonical: async (): Promise<CanonicalIngredientCandidate[]> => {
        const base =
          options.canonicalIngredients ??
          matvaretabellenImport.ingredients.map((ingredient) => ({
            id: ingredient.id,
            canonicalName: ingredient.canonicalName,
          }));
        const drafts: CanonicalIngredientCandidate[] = [];
        for (const file of await listJsonFiles(path.join(baseDir, "ingredients"))) {
          const draft = validateOrThrow(Ingredient, await readJson(file), "Ingredient");
          drafts.push({ id: draft.id, canonicalName: draft.canonicalName });
        }
        return [...base, ...drafts];
      },
      saveDraft: async (ingredient) => {
        const validated = validateOrThrow(Ingredient, ingredient, "Ingredient");
        assertSafePathSegment(validated.id, "ingredient.id");
        await writeJson(path.join(baseDir, "ingredients", `${validated.id}.json`), validated);
      },
      getById: async (ingredientId): Promise<Ingredient | undefined> => {
        // Plattformkorpus (Matvaretabellen-importen, med tetthet/gram-per-stykk) først, så utkast.
        const fromImport = matvaretabellenImport.ingredients.find((i) => i.id === ingredientId);
        if (fromImport) return fromImport;
        if (!isSafePathSegment(ingredientId)) return undefined;
        const draftPath = path.join(baseDir, "ingredients", `${ingredientId}.json`);
        if (!existsSync(draftPath)) return undefined;
        return validateOrThrow(Ingredient, await readJson(draftPath), "Ingredient");
      },
    },
    evidence: {
      // Hvert oppslag union-er inn ADMIN-INNLAGTE bevis (enter_data, ADR 0113) for samme ingrediens +
      // dimensjon, slik at et fylt datahull faktisk teller i skåringen ved neste kjøring. Admin-bevis er
      // kildebelagte, validerte EvidenceItem-er (ikke LLM-produsert), lagret per ingrediens under
      // `admin-evidence/<id>.json`.
      // Deterministisk ernæringsbevis fra den godkjente Matvaretabellen-snapshoten (health,
      // per_100g). Ustrukturerte kilder (miljø/velferd) belegges av KI-fagagenten senere når
      // kildeutdrag finnes – ADR 0057. Eksempeldata holdes utenfor (reelle skårer kun fra kilde).
      nutritionFor: async (ingredientId): Promise<EvidenceItem[]> => {
        const source =
          options.nutritionEvidence ?? (matvaretabellenImport.evidence as EvidenceItem[]);
        const base = source.filter(
          (item) =>
            item.subjectType === "ingredient" &&
            item.subjectId === ingredientId &&
            item.dimension === "health",
        );
        return [...base, ...(await loadAdminEvidenceFor(baseDir, ingredientId, "health"))];
      },
      // Miljøbevis (environment) fra de godkjente, strukturerte kildene i @etisk-mat/impact
      // (Poore & Nemecek + AGRIBALYSE + DeDuCE), nøklet på Matvaretabellen-ids (ADR 0069).
      environmentFor: async (ingredientId): Promise<EvidenceItem[]> => {
        const base = options.environmentEvidence
          ? options.environmentEvidence.filter(
              (item) =>
                item.subjectType === "ingredient" &&
                item.subjectId === ingredientId &&
                item.dimension === "environment",
            )
          : [...(pipelineEnvironmentEvidenceByIngredientId.get(ingredientId) ?? [])];
        return [...base, ...(await loadAdminEvidenceFor(baseDir, ingredientId, "environment"))];
      },
      // Dyrevelferdsbevis (welfare) fra de godkjente velferdsrubrikkene i @etisk-mat/impact
      // (melkeku/Animalia), nøklet på Matvaretabellen-ids (ADR 0075).
      welfareFor: async (ingredientId): Promise<EvidenceItem[]> => {
        const base = options.welfareEvidence
          ? options.welfareEvidence.filter(
              (item) =>
                item.subjectType === "ingredient" &&
                item.subjectId === ingredientId &&
                item.dimension === "welfare",
            )
          : [...(pipelineWelfareEvidenceByIngredientId.get(ingredientId) ?? [])];
        return [...base, ...(await loadAdminEvidenceFor(baseDir, ingredientId, "welfare"))];
      },
      // Prisbevis (price, NOK). Ingen default-priskilde i fil-pipelinen ennå – returnerer kun injisert
      // pris (tester) + admin-innlagt pris. `missing_price`-deteksjonen aktiveres når en priskilde gir
      // data (ADR 0111, «source-active»-gaten).
      priceFor: async (ingredientId): Promise<EvidenceItem[]> => {
        const base = options.priceEvidence
          ? options.priceEvidence.filter(
              (item) =>
                item.subjectType === "ingredient" &&
                item.subjectId === ingredientId &&
                item.dimension === "price",
            )
          : [];
        return [...base, ...(await loadAdminEvidenceFor(baseDir, ingredientId, "price"))];
      },
    },
    corpus: {
      hasFingerprint: async (fingerprint) => {
        for (const file of await listJsonFiles(path.join(baseDir, "candidates"))) {
          const candidate = validateOrThrow(
            RecipeCandidate,
            await readJson(file),
            "RecipeCandidate",
          );
          if (candidate.id === options.excludeCandidateId) continue;
          if (candidate.fingerprint === fingerprint) return true;
        }
        return false;
      },
      findComparableRecipes: async (): Promise<RecipeDedupExistingRecipe[]> => {
        // Alle er med, uten tak: en oppskrift som utelates, kan ikke bli funnet som duplikat. 51 oppskrifter er 15 000
        // tegn. Blir det for mye, må et forfilter sortere etter likhet, aldri etter filnavn.
        // Kandidatens egen oppskrift finnes alt når kilden er hentet på nytt, og er ikke en annen rett. En oppskrift som
        // er tatt ut av bruk, skal kunne erstattes av en bedre på samme rett.
        // Det samme gjelder oppskriften en tilpasning sier at denne erstatter.
        const candidates = await listCandidates(baseDir);
        const own = candidates.find(({ id }) => id === options.excludeCandidateId);
        const replaces = own && (await loadAdaptations(baseDir)).get(own.fingerprint)?.replaces;
        const withdrawn = new Set(
          candidates.filter(({ status }) => status === "rejected").map(({ id }) => id),
        );
        const imported = (await listImportedRecipes(baseDir)).filter(
          ({ candidateId, recipe }) =>
            candidateId !== options.excludeCandidateId &&
            !withdrawn.has(candidateId) &&
            recipe.id !== replaces,
        );
        return imported.map((entry) => ({
          recipeId: entry.recipe.id,
          title: entry.recipe.title,
          ingredientNames: entry.sourceIngredientLines,
        }));
      },
      getRecipeById: async (id): Promise<Recipe | undefined> => {
        // Underoppskrift-oppslag (ADR 0120): importerte oppskrifter ligger som recipes/<id>.json.
        // Avvis usikre id-er (sti-separatorer/null-byte) FØR vi slår dem sammen til en filsti, så en
        // crafted subRecipeId («../candidates/x») ikke kan lese utenfor recipes/ (sti-traversering).
        if (!isSafePathSegment(id)) return undefined;
        const file = path.join(baseDir, "recipes", `${id}.json`);
        if (!existsSync(file)) return undefined;
        const raw = (await readJson(file)) as { recipe?: unknown };
        return validateOrThrow(Recipe, raw.recipe, "Recipe");
      },
      getRecipeIdBySlug: async (slug) =>
        (await listImportedRecipes(baseDir)).find(({ recipe }) => recipe.slug === slug)?.recipe.id,
    },
    massFacts: {
      // Masse-faktatall-belegg (tetthet/standardvekt + kilde) per ingrediens: én JSON-fil
      // `mass-facts/<ingredientId>.json` med bevis + attributt-provenance, så det kan leses tilbake
      // (kort/gate) og senere skrives til Supabase via repository-laget.
      saveDraft: async (bundle) => {
        const ingredientId =
          bundle.attributeProvenance[0]?.subjectId ?? bundle.evidence[0]?.subjectId;
        if (ingredientId === undefined) return; // ingenting å lagre
        assertSafePathSegment(ingredientId, "ingredient.id");
        const evidence = bundle.evidence.map((item) =>
          validateOrThrow(EvidenceItem, item, "EvidenceItem"),
        );
        const attributeProvenance = bundle.attributeProvenance.map((ap) =>
          validateOrThrow(AttributeProvenance, ap, "AttributeProvenance"),
        );
        await writeJson(path.join(baseDir, "mass-facts", `${ingredientId}.json`), {
          evidence,
          attributeProvenance,
        });
      },
      listFor: async (ingredientId) => {
        if (!isSafePathSegment(ingredientId)) return { evidence: [], attributeProvenance: [] };
        const file = path.join(baseDir, "mass-facts", `${ingredientId}.json`);
        if (!existsSync(file)) return { evidence: [], attributeProvenance: [] };
        const raw = (await readJson(file)) as {
          evidence?: unknown[];
          attributeProvenance?: unknown[];
        };
        return {
          evidence: (raw.evidence ?? []).map((item) =>
            validateOrThrow(EvidenceItem, item, "EvidenceItem"),
          ),
          attributeProvenance: (raw.attributeProvenance ?? []).map((ap) =>
            validateOrThrow(AttributeProvenance, ap, "AttributeProvenance"),
          ),
        };
      },
    },
    reviewIssues: {
      save: async (candidateId, issues) => {
        await saveReviewIssues(baseDir, candidateId, issues);
      },
      listFor: async (candidateId) => loadReviewIssues(baseDir, candidateId),
    },
    adminInstructions: {
      listFor: async (candidateId) => loadAdminInstructions(baseDir, candidateId),
    },
    adaptations: {
      forSource: async (fingerprint) => (await loadAdaptations(baseDir)).get(fingerprint),
    },
    availability: { load: () => loadAvailability(baseDir) },
    usedStepDraft: async (candidateId) => {
      const file = usedStepDraftPath(baseDir, candidateId);
      return existsSync(file)
        ? validateOrThrow(StepDraft, await readJson(file), "StepDraft").steps
        : undefined;
    },
    stepRevision: {
      load: async (candidateId) => {
        const file = stepRevisionPath(baseDir, candidateId);
        return existsSync(file)
          ? validateOrThrow(StepRevisionFile, await readJson(file), "StepRevision")
          : undefined;
      },
      save: async (candidateId, revision) => {
        await clearDownstreamResponses(baseDir, candidateId, ["equip", "review"]);
        await writeJson(stepRevisionPath(baseDir, candidateId), revision);
      },
    },
    canonicalizations: {
      listFor: async (candidateId) => loadCanonicalizations(baseDir, candidateId),
    },
    ...(options.sourceRecords ? { sourceRecords: options.sourceRecords } : {}),
    ...(options.now ? { now: options.now } : {}),
    ...(options.createId ? { createId: options.createId } : {}),
  };
}

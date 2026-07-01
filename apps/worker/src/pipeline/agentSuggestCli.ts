import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { buildWelfareSourceFromSuggestion, Ingredient, IngredientGapDimension } from "@etisk-mat/domain";
import type { ProvenanceRun, Recipe, StoredIngredientGapHint } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  gapFillSourceSelectionPrompt,
  substitutionSuggestionPrompt,
  welfareSourceClassificationPrompt,
  type GapFillSourceSelectionContext,
  type SubstitutionSuggestionContext,
  type WelfareSourceClassificationContext,
} from "@etisk-mat/prompts";
import { createStubModelClient, type ModelClient } from "@etisk-mat/agents";
import {
  NON_NORWEGIAN_DAIRY_IDS,
  pipelineWelfareEvidenceByIngredientId,
  runWelfareAcquire,
} from "@etisk-mat/impact";
import {
  createSupabaseServerClient,
  SupabaseIngredientGapHintRepository,
} from "@etisk-mat/repository";
import { isApprovedSourceUrl } from "@etisk-mat/sources";
import { ANIMAL_WELFARE_CATEGORIES } from "./acquireGapsCli";
import { createFilePipelineStores } from "./fileStores";
import { suggestSubstitutions } from "../workflows/suggestSubstitutions";
import { suggestWelfareSource } from "../workflows/suggestWelfareSource";
import { suggestGapFill } from "../workflows/suggestGapFill";

/**
 * Routine-håndtrykk for de FRAKOBLEDE forslags-workflowene (ADR 0140, bygger på ADR 0053).
 *
 * De frakoblede workflowene `suggestWelfareSource` (ADR 0138) og `suggestSubstitutions` (ADR 0124) tar
 * en injisert `ModelClient`, men hadde ingen kjøreflate – `.run()` (Inngest) kaster fortsatt. Denne
 * CLI-en speiler import-pipelinens fil-håndtrykk (`pipelineCli.ts`): `start` skriver den EKSAKTE
 * versjonerte prompten til en fil, Claude Code-Routinen (på abonnement, INGEN API-nøkkel) skriver
 * svaret til en svar-fil, og `submit` mater svaret gjennom workflowen via en ekko-`ModelClient`. Dermed
 * kjøres NØYAKTIG samme Zod-validering, bundne skjema (rett ingrediens/linje) og `ProvenanceRun`-bygging
 * som med en direkte API-klient – garantiene er i kode, ikke avhengige av at Routinen «husker» dem.
 *
 * Prinsipp 9: modellen tolker KUN tekst (hvilket kildedyr / hvilken substitusjon). Velferds-/faktatall
 * er deterministiske og produseres aldri av modellen. Et entydig, validert kildedyr-forslag persisteres
 * deterministisk via `runWelfareAcquire`; et «usikker»-forslag (sourceAnimal=null) auto-persisteres
 * ALDRI – det går til admin-review (missing_welfare, ADR 0135).
 */

export interface AgentCliResult {
  /** Menneskelesbar oppsummering (skrives til stdout). */
  message: string;
  /** false = forventet stopp (manglende/ugyldig svar) som krever retting + nytt forsøk. */
  ok: boolean;
}

export interface AgentCliIo {
  now?: () => Date;
  createId?: () => string;
  /** Modellnavnet som spores i provenance for Routine-leverte svar. */
  modelName?: string;
  dryRun?: boolean;
  /** Fixtures-katalog for den auto-hentede kildedyr-mappingen (test). Default: impact-pakkens egen. */
  welfareFixturesDir?: string;
  /** Allerede velferds-mappede ingrediens-id-er (test). Default: index-kartet. */
  alreadyMappedWelfare?: ReadonlySet<string>;
  /** Kjente ikke-norske meierivarer (test). Default: index-settet. */
  nonNorwegianDairy?: ReadonlySet<string>;
  /** Korpus-ingredienser å skanne i `list` (test). Default: Matvaretabellen-importen. */
  corpusIngredients?: Ingredient[];
  /**
   * Kilde for «fyll hull»-hint (test). Default: `ingredient_gap_hints` i Supabase via service-role.
   * Injiseres i tester så CLI-en kan kjøres uten en Supabase-tilkobling.
   */
  loadGapHints?: () => Promise<StoredIngredientGapHint[]>;
}

/** Ekko-klient: «modellen» er svar-filen Routinen skrev. Spores ærlig i provenance (ADR 0053). */
function echoClient(responseText: string, modelName: string): ModelClient {
  return createStubModelClient(() => responseText, { provider: "anthropic", name: modelName });
}

function modelNameOf(io: AgentCliIo): string {
  return io.modelName ?? process.env.PIPELINE_MODEL_NAME ?? "claude-code-routine";
}

function workDir(baseDir: string, workflow: string, key: string): string {
  return path.join(baseDir, "agent", workflow, key);
}

function workPath(baseDir: string, workflow: string, key: string, file: string): string {
  return path.join(workDir(baseDir, workflow, key), file);
}

async function writeText(filePath: string, text: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, text.endsWith("\n") ? text : `${text}\n`, "utf8");
}

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await writeText(filePath, JSON.stringify(value, null, 2));
}

async function readMaybe(filePath: string): Promise<string | undefined> {
  return readFile(filePath, "utf8").catch(() => undefined);
}

/** Felles halt-melding for en kjøring som ikke validerte (samme mønster som pipelineCli). */
function describeHalt(run: ProvenanceRun): string {
  const validationErrors = run.outputs[0]?.validationErrors ?? [];
  const detail = validationErrors.length
    ? `Valideringsfeil:\n${validationErrors.join("\n").slice(0, 3000)}`
    : (run.errors.join("; ") || "Ukjent feil.");
  return [
    `STOPPET (kjøring ${run.status}).`,
    detail,
    "Rett svar-filen og kjør samme submit-kommando på nytt.",
  ].join("\n");
}

// --------------------------------------------------------------------------------------------------
// Kildedyr-klassifisering (suggestWelfareSource, ADR 0138)
// --------------------------------------------------------------------------------------------------

const WELFARE_WORKFLOW = "welfare-source";

/** Konteksten `start` skrev, lest tilbake av `submit` (så samme input bygger samme provenance). */
const WelfareContextFile = z.object({
  ingredientId: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
});

/** Leser pipeline-utkast-ingrediensene (data/pipeline/ingredients/*.json), validert som Ingredient. */
async function loadDraftIngredients(baseDir: string): Promise<Ingredient[]> {
  const dir = path.join(baseDir, "ingredients");
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  const drafts: Ingredient[] = [];
  for (const file of files) {
    try {
      drafts.push(Ingredient.parse(JSON.parse(await readFile(path.join(dir, file), "utf8"))));
    } catch {
      // Ugyldige/uferdige utkast hoppes over – `list` er en oversikt, ikke en valideringsgate.
    }
  }
  return drafts;
}

/**
 * `agent welfare-source list`: skanner ingredienskorpuset (Matvaretabellen + pipeline-utkast) etter
 * ANIMALSKE ingredienser (meieri/kjøtt/fisk) som ennå MANGLER en kildedyr-mapping, og foreslår en
 * `start`-kommando per ingrediens. Speiler nøyaktig acquire-gaps' velferds-flagg (samme animalske
 * kategorier, samme «allerede mappet»- og ikke-norsk-meieri-vakter), så lista og pipelinen er konsistente.
 */
export async function handleWelfareSourceList(
  baseDir: string,
  io: AgentCliIo = {},
): Promise<AgentCliResult> {
  const alreadyMapped =
    io.alreadyMappedWelfare ?? new Set(pipelineWelfareEvidenceByIngredientId.keys());
  const nonNorwegianDairy = io.nonNorwegianDairy ?? NON_NORWEGIAN_DAIRY_IDS;
  const corpus = io.corpusIngredients ?? (matvaretabellenImport.ingredients as Ingredient[]);

  // Korpus + utkast, deduplisert på id (utkast kan re-nøkle en korpus-id; korpuset vinner).
  const byId = new Map<string, Ingredient>();
  for (const ingredient of [...corpus, ...(await loadDraftIngredients(baseDir))]) {
    if (!byId.has(ingredient.id)) byId.set(ingredient.id, ingredient);
  }

  const needing = [...byId.values()]
    .filter((i) => i.category !== undefined && ANIMAL_WELFARE_CATEGORIES.has(i.category))
    .filter((i) => !alreadyMapped.has(i.id) && !nonNorwegianDairy.has(i.id))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  if (needing.length === 0) {
    return {
      ok: true,
      message:
        "Ingen animalske ingredienser mangler kildedyr-klassifisering. Alle meieri-/kjøtt-/fisk-" +
        "ingredienser har enten en mapping eller er bevisst utelatt (ikke-norsk meieri).",
    };
  }

  const lines = needing.map(
    (i) =>
      `  - ${i.id} | ${i.canonicalName} [${i.category}]\n` +
      `      pnpm agent welfare-source start --ingredient ${i.id}`,
  );
  return {
    ok: true,
    message:
      `${needing.length} animalsk(e) ingrediens(er) mangler kildedyr-klassifisering:\n` +
      lines.join("\n") +
      `\n  Kjør «start» for én, svar i svar-fila, og kjør «submit» (se runbook agent-suggestion-handshake).`,
  };
}

export interface WelfareSourceStartOverrides {
  name?: string;
  category?: string;
  description?: string;
}

/**
 * `agent welfare-source start --ingredient <id>`: slår opp ingrediensens navn/kategori (korpus +
 * pipeline-utkast), bygger klassifiserings-konteksten og skriver den EKSAKTE versjonerte prompten.
 */
export async function handleWelfareSourceStart(
  ingredientId: string,
  baseDir: string,
  overrides: WelfareSourceStartOverrides = {},
  io: AgentCliIo = {},
): Promise<AgentCliResult> {
  const stores = createFilePipelineStores(baseDir, { now: io.now, createId: io.createId });
  let ingredient: Ingredient | undefined;
  try {
    ingredient = await stores.ingredients.getById(ingredientId);
  } catch {
    ingredient = undefined;
  }
  const name = overrides.name ?? ingredient?.canonicalName;
  if (!name) {
    return {
      ok: false,
      message:
        `Fant ikke ingrediensen «${ingredientId}» i korpuset (Matvaretabellen + pipeline-utkast), og ` +
        `--name er ikke oppgitt. Oppgi --name «...» (og ev. --category) for å klassifisere likevel.`,
    };
  }
  const context: WelfareSourceClassificationContext = {
    ingredientId,
    name,
    ...(overrides.category ?? ingredient?.category
      ? { category: overrides.category ?? ingredient?.category }
      : {}),
    ...(overrides.description ? { description: overrides.description } : {}),
  };

  await writeJson(workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "context.json"), context);
  await writeText(
    workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "classify.prompt.md"),
    welfareSourceClassificationPrompt(context),
  );
  return {
    ok: true,
    message:
      `Kildedyr-klassifisering klargjort for «${name}» (${ingredientId}).\n` +
      `  NESTE: les ${workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "classify.prompt.md")}\n` +
      `  svar med KUN JSON i ${workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "classify.response.json")}\n` +
      `  og kjør: pnpm agent welfare-source submit --ingredient ${ingredientId}`,
  };
}

/**
 * `agent welfare-source submit --ingredient <id>`: mater svar-filen gjennom `suggestWelfareSource` via
 * ekko-klienten, validerer (bundet til ingrediensen), og persisterer trygt:
 *   - entydig kildedyr → `buildWelfareSourceFromSuggestion` + `runWelfareAcquire` (auto-innhentet velferd),
 *   - «usikker» (sourceAnimal=null) → IKKE persistert; til admin-review (missing_welfare).
 */
export async function handleWelfareSourceSubmit(
  ingredientId: string,
  baseDir: string,
  io: AgentCliIo = {},
): Promise<AgentCliResult> {
  const contextText = await readMaybe(
    workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "context.json"),
  );
  if (contextText === undefined) {
    return {
      ok: false,
      message: `Fant ingen klargjort klassifisering for «${ingredientId}». Kjør «agent welfare-source start --ingredient ${ingredientId}» først.`,
    };
  }
  const context = WelfareContextFile.parse(JSON.parse(contextText));

  const responseText = await readMaybe(
    workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "classify.response.json"),
  );
  if (responseText === undefined) {
    return {
      ok: false,
      message:
        `Svar-filen mangler for «${ingredientId}».\n` +
        `  NESTE: les ${workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "classify.prompt.md")}\n` +
        `  svar med KUN JSON i ${workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "classify.response.json")}\n` +
        `  og kjør submit på nytt.`,
    };
  }

  const client = echoClient(responseText, modelNameOf(io));
  const result = await suggestWelfareSource(context, client, {
    now: io.now,
    // UUID-id på kjøringen så provenanceRunId tilfredsstiller lagringspolicyen (UUID) når den
    // persisteres (substitusjoner i Supabase; speiles for velferd). Tester injiserer egen id.
    createId: io.createId ?? randomUUID,
  });
  await writeJson(workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "run.json"), result.run);
  if (result.run.status !== "succeeded" || !result.data) {
    return { ok: false, message: describeHalt(result.run) };
  }

  const { suggestion } = result.data;

  // «Usikker» (sourceAnimal=null): tvetydig opphav auto-innhentes ALDRI (ADR 0135/0138). Til admin.
  if (suggestion.sourceAnimal === null) {
    return {
      ok: true,
      message:
        `USIKKER: agenten kunne ikke fastslå kildedyr for «${context.name}» (${ingredientId}).\n` +
        `  Begrunnelse: ${suggestion.rationale}\n` +
        `  Ingenting auto-innhentet – ingrediensen forblir «Ikke vurdert» og går til admin-review ` +
        `(missing_welfare, ADR 0135).`,
    };
  }

  // Norsk-spesifikk vakt: kjente ikke-norske meierivarer bygger på norske velferdsfakta som ikke
  // gjelder – avvis (heller hull enn feil provenans), som acquire-welfare (ADR 0075).
  const nonNorwegianDairy = io.nonNorwegianDairy ?? NON_NORWEGIAN_DAIRY_IDS;
  if (suggestion.sourceAnimal === "melkeku" && nonNorwegianDairy.has(ingredientId)) {
    return {
      ok: false,
      message:
        `AVVIST: «${ingredientId}» er en kjent ikke-norsk meierivare. Melkeku-rubrikken bygger på ` +
        `norske velferdsfakta og gjelder ikke – ingen auto-innhenting (heller hull enn feil provenans).`,
    };
  }

  // Allerede kildedyr-mappet (kuratert seed eller tidligere innhentet) → ingenting å gjøre.
  const alreadyMapped =
    io.alreadyMappedWelfare ?? new Set(pipelineWelfareEvidenceByIngredientId.keys());
  if (alreadyMapped.has(ingredientId)) {
    return {
      ok: true,
      message: `«${ingredientId}» har allerede en kildedyr-mapping (${suggestion.sourceAnimal}). Ingenting å gjøre.`,
    };
  }

  // Broen: bygg en validert, sporbar IngredientWelfareSource (kaster ved «usikker» – allerede håndtert).
  const welfareSource = buildWelfareSourceFromSuggestion(suggestion, {
    provenanceRunId: result.run.id,
  });
  await writeJson(
    workPath(baseDir, WELFARE_WORKFLOW, ingredientId, "welfare-source.json"),
    welfareSource,
  );

  // Persistér klassifiseringen i acquired-welfare-sources.json (deterministisk velferd fra rubrikken).
  const acquire = runWelfareAcquire({
    ingredientId,
    sourceAnimal: suggestion.sourceAnimal,
    rationale: suggestion.rationale,
    dryRun: io.dryRun ?? false,
    ...(io.welfareFixturesDir ? { fixturesDir: io.welfareFixturesDir } : {}),
  });
  const dryNote = io.dryRun ? "\n  TØRRKJØRING – ingenting skrevet til fixturen." : "";
  const syncNote = io.dryRun
    ? ""
    : "\n  Husk å committe acquired-welfare-sources.json. Web skårer oppskrifter live (ADR 0141–0143), " +
      "så effekten slår inn ved neste visning – intet bundle-steg.";
  return {
    ok: true,
    message:
      `KLASSIFISERT: «${context.name}» (${ingredientId}) → ${suggestion.sourceAnimal}.\n` +
      `  Begrunnelse: ${suggestion.rationale}\n` +
      `  ${acquire.message}${dryNote}${syncNote}`,
  };
}

// --------------------------------------------------------------------------------------------------
// Substitusjons-forslag (suggestSubstitutions, ADR 0124)
// --------------------------------------------------------------------------------------------------

const SUBSTITUTION_WORKFLOW = "substitutions";

/** Inngangskontekst for substitusjons-forslag (validerer --input-fila). */
const SubstitutionContextFile = z.object({
  recipeTitle: z.string().min(1),
  ingredients: z
    .array(
      z.object({
        position: z.number().int().min(0),
        ingredientId: z.string().min(1),
        name: z.string().min(1),
        displayQuantity: z.number().optional(),
        displayUnit: z.string().optional(),
        category: z.string().optional(),
        note: z.string().optional(),
      }),
    )
    .min(1),
  availableIngredients: z
    .array(
      z.object({ id: z.string().min(1), name: z.string().min(1), category: z.string().optional() }),
    )
    .min(1),
});

/** Norsk navn utledet av en ingrediens-id/slug, f.eks. «ing-mvt-hvitlok» → «hvitlok». Reserve-navn. */
function ingredientNameFromId(id: string): string {
  return id
    .replace(/^ing-(mvt-)?/, "")
    .replace(/-/g, " ")
    .trim();
}

/** Oppslag konteksten trenger: ingrediensnavn/-kategori per id, og korpus-kandidatene som erstatninger. */
export interface SubstitutionContextLookups {
  getIngredient(id: string): Promise<{ canonicalName: string; category?: string } | undefined>;
  listCandidates(): Promise<{ id: string; name: string; category?: string }[]>;
}

/**
 * Bygger `SubstitutionSuggestionContext` fra en oppskrift (linjeoppslag mot korpuset) – ren funksjon
 * over injiserte oppslag, så den er testbar uten filsystem/Supabase. Hver linje refereres på POSISJON
 * (stabil linjereferanse), navnet løses mot korpuset (reserve: slug-utledet navn), og hele
 * korpus-kandidatlista tilbys som lovlige erstatninger (agenten kan ikke dikte opp id-er; «erstatt X
 * med X» avvises av det bundne skjemaet ved submit).
 */
export async function buildSubstitutionContext(
  recipe: Recipe,
  lookups: SubstitutionContextLookups,
): Promise<SubstitutionSuggestionContext> {
  const ingredients: SubstitutionSuggestionContext["ingredients"] = [];
  for (let position = 0; position < recipe.ingredients.length; position += 1) {
    const line = recipe.ingredients[position]!;
    const resolved = await lookups.getIngredient(line.ingredientId);
    const note = line.note ?? line.form;
    ingredients.push({
      position,
      ingredientId: line.ingredientId,
      name: resolved?.canonicalName ?? ingredientNameFromId(line.ingredientId),
      ...(line.displayQuantity !== undefined ? { displayQuantity: line.displayQuantity } : {}),
      ...(line.displayUnit !== undefined ? { displayUnit: line.displayUnit } : {}),
      ...(resolved?.category ? { category: resolved.category } : {}),
      ...(note ? { note } : {}),
    });
  }
  return {
    recipeTitle: recipe.title,
    ingredients,
    availableIngredients: await lookups.listCandidates(),
  };
}

/** Skriver kontekst + versjonert prompt for substitusjons-håndtrykket, og bygger neste-steg-meldingen. */
async function writeSubstitutionWork(
  context: SubstitutionSuggestionContext,
  key: string,
  baseDir: string,
): Promise<AgentCliResult> {
  await writeJson(workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "context.json"), context);
  await writeText(
    workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggest.prompt.md"),
    substitutionSuggestionPrompt(context),
  );
  return {
    ok: true,
    message:
      `Substitusjons-forslag klargjort for «${context.recipeTitle}» (${context.ingredients.length} linjer).\n` +
      `  NESTE: les ${workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggest.prompt.md")}\n` +
      `  svar med KUN JSON i ${workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggest.response.json")}\n` +
      `  og kjør: pnpm agent substitutions submit --key ${key}`,
  };
}

/**
 * `agent substitutions start --recipe <id> [--key <key>]`: bygger konteksten AUTOMATISK fra en
 * pipeline-oppskrift (data/pipeline/recipes/<id>.json) + ingredienskorpuset, og skriver prompten. Ingen
 * håndskrevet kontekst-fil. Nøkler arbeidet på `--key` (default: oppskrifts-id-en).
 */
export async function handleSubstitutionsStartFromRecipe(
  recipeId: string,
  key: string,
  baseDir: string,
  io: AgentCliIo = {},
): Promise<AgentCliResult> {
  const stores = createFilePipelineStores(baseDir, { now: io.now, createId: io.createId });
  const recipe = await stores.corpus.getRecipeById?.(recipeId);
  if (!recipe) {
    return {
      ok: false,
      message:
        `Fant ikke oppskriften «${recipeId}» (data/pipeline/recipes/${recipeId}.json). ` +
        `Kjør «pnpm pipeline status» for å se importerte oppskrifter, eller bruk --input <ctx.json>.`,
    };
  }
  const context = await buildSubstitutionContext(recipe, {
    getIngredient: async (id) => {
      const ingredient = await stores.ingredients.getById(id);
      return ingredient
        ? { canonicalName: ingredient.canonicalName, category: ingredient.category }
        : undefined;
    },
    listCandidates: async () =>
      (await stores.ingredients.listCanonical()).map((candidate) => ({
        id: candidate.id,
        name: candidate.canonicalName,
      })),
  });
  // Selvbeskrivende artefakt: lagre hvilken oppskrift forslaget gjelder, så review-/bundle-laget
  // (ADR 0124) kan knytte et godkjent forslag til riktig oppskrift uten å gjette fra arbeidsmappa.
  await writeJson(workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "meta.json"), { recipeId });
  return writeSubstitutionWork(context, key, baseDir);
}

/**
 * `agent substitutions start --input <ctx.json> --key <key>`: validerer en HÅNDSKREVET kontekst og
 * skriver prompten. Reserve for oppskrifter utenfor fil-pipelinen; `--recipe` bygger konteksten selv.
 */
export async function handleSubstitutionsStart(
  inputFile: string,
  key: string,
  baseDir: string,
): Promise<AgentCliResult> {
  const raw = await readMaybe(path.resolve(inputFile));
  if (raw === undefined) {
    return { ok: false, message: `Fant ikke input-fila «${inputFile}».` };
  }
  let context: SubstitutionSuggestionContext;
  try {
    context = SubstitutionContextFile.parse(JSON.parse(raw));
  } catch (error) {
    return {
      ok: false,
      message: `Ugyldig substitusjons-kontekst i «${inputFile}»: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  return writeSubstitutionWork(context, key, baseDir);
}

/**
 * `agent substitutions submit --key <key>`: mater svar-filen gjennom `suggestSubstitutions` via
 * ekko-klienten og validerer (bundet til oppskriftens linjer + korpuset). Skriver det validerte
 * forslaget som et artefakt for senere review-/persistens-wiring (TODO Fase 7). Persisterer ikke til DB.
 */
export async function handleSubstitutionsSubmit(
  key: string,
  baseDir: string,
  io: AgentCliIo = {},
): Promise<AgentCliResult> {
  const contextText = await readMaybe(
    workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "context.json"),
  );
  if (contextText === undefined) {
    return {
      ok: false,
      message: `Fant ingen klargjort substitusjons-kontekst for «${key}». Kjør «agent substitutions start» først.`,
    };
  }
  const context = SubstitutionContextFile.parse(JSON.parse(contextText));

  const responseText = await readMaybe(
    workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggest.response.json"),
  );
  if (responseText === undefined) {
    return {
      ok: false,
      message:
        `Svar-filen mangler for «${key}».\n` +
        `  NESTE: les ${workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggest.prompt.md")}\n` +
        `  svar med KUN JSON i ${workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggest.response.json")}\n` +
        `  og kjør submit på nytt.`,
    };
  }

  const client = echoClient(responseText, modelNameOf(io));
  const result = await suggestSubstitutions(context, client, {
    now: io.now,
    // UUID-id på kjøringen så provenanceRunId tilfredsstiller substitusjons-repoets UUID-policy når
    // et godkjent forslag persisteres (Codex P1). Tester injiserer egen deterministisk id.
    createId: io.createId ?? randomUUID,
  });
  await writeJson(workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "run.json"), result.run);
  if (result.run.status !== "succeeded" || !result.data) {
    return { ok: false, message: describeHalt(result.run) };
  }

  await writeJson(
    workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggestions.json"),
    result.data,
  );
  const count = result.data.suggestions.length;
  return {
    ok: true,
    message:
      `FORSLAG VALIDERT: ${count} substitusjons-forslag for «${context.recipeTitle}».\n` +
      `  Lagret: ${workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggestions.json")} (modell-vurdering).\n` +
      `  Persisteres ikke automatisk – går gjennom admin-review før det blir en publisert ` +
      `IngredientSubstitution (TODO Fase 7).`,
  };
}

// --------------------------------------------------------------------------------------------------
// Fyll hull: kilde-oppslag fra hint-køen (suggestGapFill, ADR 0147)
// --------------------------------------------------------------------------------------------------

const GAP_FILL_WORKFLOW = "gap-fill";

/** Stabil arbeidsnøkkel per hull (ingrediens + dimensjon). */
function gapFillKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}__${dimension}`;
}

/** Konteksten `start` skrev, lest tilbake av `submit` (så samme input bygger samme provenance). */
const GapFillContextFile = z.object({
  ingredientId: z.string().min(1),
  ingredientName: z.string().min(1),
  dimension: IngredientGapDimension,
  category: z.string().min(1).optional(),
  adminComment: z.string().min(1).optional(),
  adminSourceUrl: z.string().min(1).optional(),
  adminSourceApproved: z.boolean().optional(),
});

/**
 * Leser «fyll hull»-hint fra `ingredient_gap_hints` (Supabase, service-role) med mindre en test injiserer
 * en egen kilde. Kaster den friendly Supabase-feilen videre til kalleren, som gir en tydelig melding.
 */
async function loadGapHints(io: AgentCliIo): Promise<StoredIngredientGapHint[]> {
  if (io.loadGapHints) return io.loadGapHints();
  const repo = SupabaseIngredientGapHintRepository.fromSupabaseClient(createSupabaseServerClient());
  return repo.list();
}

/** Kort, ensartet melding når Supabase ikke er konfigurert (lokal dev/CI). */
function gapHintStoreUnavailable(error: unknown): AgentCliResult {
  return {
    ok: false,
    message:
      `Kunne ikke lese «fyll hull»-hint fra databasen: ${error instanceof Error ? error.message : String(error)}\n` +
      `  Sett SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (se .env.example) for å lese hint-køen.`,
  };
}

/**
 * `agent gap-fill list`: lister ALLE innsendte («submitted») hint fra køen, og foreslår en
 * `start`-kommando per hull (ingrediens + dimensjon). «dismissed» (skjult som ikke relevant) hoppes over.
 */
export async function handleGapFillList(io: AgentCliIo = {}): Promise<AgentCliResult> {
  let hints: StoredIngredientGapHint[];
  try {
    hints = await loadGapHints(io);
  } catch (error) {
    return gapHintStoreUnavailable(error);
  }
  const submitted = hints
    .filter((h) => h.status === "submitted")
    .sort((a, b) =>
      a.ingredientId === b.ingredientId
        ? a.dimension < b.dimension
          ? -1
          : 1
        : a.ingredientId < b.ingredientId
          ? -1
          : 1,
    );
  if (submitted.length === 0) {
    return { ok: true, message: "Ingen innsendte «fyll hull»-hint i køen." };
  }
  const lines = submitted.map((h) => {
    const note = h.comment ? ` — «${h.comment}»` : "";
    const src = h.sourceUrl ? ` [kilde-lenke: ${h.sourceUrl}]` : "";
    return (
      `  - ${h.ingredientId} / ${h.dimension}${note}${src}\n` +
      `      pnpm agent gap-fill start --ingredient ${h.ingredientId} --dimension ${h.dimension}`
    );
  });
  return {
    ok: true,
    message:
      `${submitted.length} innsendt(e) «fyll hull»-hint i køen:\n` +
      lines.join("\n") +
      `\n  Kjør «start» for ett, svar i svar-fila, og kjør «submit» (se runbook agent-suggestion-handshake).`,
  };
}

/**
 * `agent gap-fill start --ingredient <id> --dimension <dim>`: slår opp hintet i køen, bygger
 * kilde-oppslags-konteksten (ingrediensnavn/-kategori fra korpuset + admins kommentar/URL, med en
 * deterministisk godkjent-domene-sjekk på URL-en) og skriver den EKSAKTE versjonerte prompten.
 */
export async function handleGapFillStart(
  ingredientId: string,
  dimension: string,
  baseDir: string,
  io: AgentCliIo = {},
): Promise<AgentCliResult> {
  const parsedDimension = IngredientGapDimension.safeParse(dimension);
  if (!parsedDimension.success) {
    return {
      ok: false,
      message: `Ukjent dimensjon «${dimension}». Gyldige: ${IngredientGapDimension.options.join(", ")}.`,
    };
  }

  let hints: StoredIngredientGapHint[];
  try {
    hints = await loadGapHints(io);
  } catch (error) {
    return gapHintStoreUnavailable(error);
  }
  const hint = hints.find(
    (h) =>
      h.ingredientId === ingredientId &&
      h.dimension === parsedDimension.data &&
      h.status === "submitted",
  );
  if (!hint) {
    return {
      ok: false,
      message:
        `Fant ingen innsendt hint for «${ingredientId}» / «${dimension}» i køen. ` +
        `Kjør «pnpm agent gap-fill list» for å se køen.`,
    };
  }

  const stores = createFilePipelineStores(baseDir, { now: io.now, createId: io.createId });
  let ingredient: Ingredient | undefined;
  try {
    ingredient = await stores.ingredients.getById(ingredientId);
  } catch {
    ingredient = undefined;
  }
  const ingredientName = ingredient?.canonicalName ?? ingredientNameFromId(ingredientId);

  // Godkjent-domene-sjekk (ADR 0051): admins URL er kun en pekepinn – vi crawler den aldri, men merker
  // om den er på et godkjent kildedomene så prompten (og admin) vet om den er en kilde-KANDIDAT.
  const adminSourceApproved =
    hint.sourceUrl !== undefined ? isApprovedSourceUrl(hint.sourceUrl) : undefined;

  const context: GapFillSourceSelectionContext = {
    ingredientId,
    ingredientName,
    dimension: parsedDimension.data,
    ...(ingredient?.category ? { category: ingredient.category } : {}),
    ...(hint.comment ? { adminComment: hint.comment } : {}),
    ...(hint.sourceUrl ? { adminSourceUrl: hint.sourceUrl } : {}),
    ...(adminSourceApproved !== undefined ? { adminSourceApproved } : {}),
  };

  const key = gapFillKey(ingredientId, parsedDimension.data);
  await writeJson(workPath(baseDir, GAP_FILL_WORKFLOW, key, "context.json"), context);
  await writeText(
    workPath(baseDir, GAP_FILL_WORKFLOW, key, "select.prompt.md"),
    gapFillSourceSelectionPrompt(context),
  );
  return {
    ok: true,
    message:
      `Kilde-oppslag klargjort for «${ingredientName}» (${ingredientId}) / ${parsedDimension.data}.\n` +
      `  NESTE: les ${workPath(baseDir, GAP_FILL_WORKFLOW, key, "select.prompt.md")}\n` +
      `  svar med KUN JSON i ${workPath(baseDir, GAP_FILL_WORKFLOW, key, "select.response.json")}\n` +
      `  og kjør: pnpm agent gap-fill submit --ingredient ${ingredientId} --dimension ${parsedDimension.data}`,
  };
}

/**
 * `agent gap-fill submit --ingredient <id> --dimension <dim>`: mater svar-filen gjennom `suggestGapFill`
 * via ekko-klienten (bundet til ingrediensen + dimensjonen), og skriver et sporbart forslags-artefakt.
 *
 * «Usikker» (lookupKey = null) innhentes ALDRI – hullet forblir til admin. Ved en oppslagsnøkkel
 * skrives forslaget, og NESTE steg (den deterministiske innhentingen mot den godkjente kilden) kobles
 * på i en egen slice. Persisterer ingenting til skåringen – forslaget går gjennom review (ADR 0113).
 */
export async function handleGapFillSubmit(
  ingredientId: string,
  dimension: string,
  baseDir: string,
  io: AgentCliIo = {},
): Promise<AgentCliResult> {
  const parsedDimension = IngredientGapDimension.safeParse(dimension);
  if (!parsedDimension.success) {
    return {
      ok: false,
      message: `Ukjent dimensjon «${dimension}». Gyldige: ${IngredientGapDimension.options.join(", ")}.`,
    };
  }
  const key = gapFillKey(ingredientId, parsedDimension.data);

  const contextText = await readMaybe(workPath(baseDir, GAP_FILL_WORKFLOW, key, "context.json"));
  if (contextText === undefined) {
    return {
      ok: false,
      message: `Fant ingen klargjort kontekst for «${ingredientId}» / «${dimension}». Kjør «agent gap-fill start» først.`,
    };
  }
  const context = GapFillContextFile.parse(JSON.parse(contextText));

  const responseText = await readMaybe(
    workPath(baseDir, GAP_FILL_WORKFLOW, key, "select.response.json"),
  );
  if (responseText === undefined) {
    return {
      ok: false,
      message:
        `Svar-filen mangler for «${ingredientId}» / «${dimension}».\n` +
        `  NESTE: les ${workPath(baseDir, GAP_FILL_WORKFLOW, key, "select.prompt.md")}\n` +
        `  svar med KUN JSON i ${workPath(baseDir, GAP_FILL_WORKFLOW, key, "select.response.json")}\n` +
        `  og kjør submit på nytt.`,
    };
  }

  const client = echoClient(responseText, modelNameOf(io));
  const result = await suggestGapFill(
    { ...context, dimension: context.dimension },
    client,
    // UUID-id på kjøringen så provenanceRunId tilfredsstiller lagringspolicyen (UUID) når forslaget
    // senere blir et kildebelagt bevis. Tester injiserer egen deterministisk id.
    { now: io.now, createId: io.createId ?? randomUUID },
  );
  await writeJson(workPath(baseDir, GAP_FILL_WORKFLOW, key, "run.json"), result.run);
  if (result.run.status !== "succeeded" || !result.data) {
    return { ok: false, message: describeHalt(result.run) };
  }

  const { suggestion } = result.data;

  // «Usikker»: agenten fant ingen trygg oppslagsnøkkel fra hintet. Ingenting innhentes – til admin.
  if (suggestion.lookupKey === null) {
    return {
      ok: true,
      message:
        `USIKKER: agenten fant ingen trygg oppslagsnøkkel for «${context.ingredientName}» ` +
        `(${ingredientId}) / ${context.dimension}.\n` +
        `  Begrunnelse: ${suggestion.rationale}\n` +
        `  Ingenting innhentet – hullet forblir til admin.`,
    };
  }

  await writeJson(workPath(baseDir, GAP_FILL_WORKFLOW, key, "suggestion.json"), result.data);
  const sourceNote =
    context.adminSourceUrl !== undefined && context.adminSourceApproved !== true
      ? `\n  Merk: admins kilde-lenke (${context.adminSourceUrl}) er IKKE på et godkjent domene – ` +
        `den crawles aldri (ADR 0051); behandle den som kandidat til kilde-review.`
      : "";
  return {
    ok: true,
    message:
      `FORSLAG VALIDERT: oppslag «${suggestion.lookupKey}» for «${context.ingredientName}» ` +
      `(${ingredientId}) / ${context.dimension} (confidence ${suggestion.confidence}).\n` +
      `  Begrunnelse: ${suggestion.rationale}\n` +
      `  Lagret: ${workPath(baseDir, GAP_FILL_WORKFLOW, key, "suggestion.json")} (modell-vurdering).\n` +
      `  NESTE: den deterministiske innhentingen (${context.dimension} fra godkjent kilde) med denne ` +
      `oppslagsnøkkelen kobles på i en egen slice; forslaget går gjennom review før det teller.` +
      sourceNote,
  };
}

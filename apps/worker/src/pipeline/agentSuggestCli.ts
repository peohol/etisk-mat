import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  buildWelfareSourceFromSuggestion,
  gapFillSuggestionSchemaFor,
  IngredientCategory,
  Ingredient,
  IngredientGapDimension,
  isAgentQueueGapDimension,
} from "@etisk-mat/domain";
import type { ProvenanceRun, Recipe, StoredIngredientGapHint } from "@etisk-mat/domain";
import {
  fetchFoodsCatalogue,
  matvaretabellenImport,
  runNutritionAcquire,
  type ApiFood,
  type NutritionAcquireStatus,
} from "@etisk-mat/matvaretabellen";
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
  pooreNemecekProductCategory,
  runEnvironmentAcquire,
  runWelfareAcquire,
  suggestPooreNemecekProduct,
  type EnvironmentAcquireResult,
} from "@etisk-mat/impact";
import {
  runPriceAcquire,
  type PriceAcquireResult,
  type PriceAcquireStatus,
} from "@etisk-mat/public-data";
import {
  createSupabaseServerClient,
  SupabaseIngredientGapHintRepository,
  SupabaseIngredientRepository,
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
  /**
   * Dimensjonene som fylles av agentkøen og derfor ikke behandles av «fyll hull»-løypa her.
   * Default: `ADMIN_APPROVAL_RETIRED_DIMENSIONS` (alle fire). Tester av den gamle løypa setter [].
   */
  agentQueueDimensions?: readonly string[];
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

  // --- Fyll hull: deterministisk innhenting i submit (slice 3b, ADR 0147) ---
  // Alle nettverks-/katalog-avhengige innhentinger er injiserbare så CLI-testene kjører uten nett.
  /** Matvaretabellen-katalog for ernærings-oppslaget (test). Default: live `fetchFoodsCatalogue`. */
  foods?: ApiFood[];
  /** Fixtures-katalog for ernærings-innhentingen (test). Default: matvaretabellen-pakkens egen. */
  nutritionFixturesDir?: string;
  /** Fixtures-katalog for miljø-innhentingen (test). Default: impact-pakkens egen. */
  impactFixturesDir?: string;
  /** Fixtures-katalog for pris-innhentingen (test). Default: public-data-pakkens egen. */
  priceFixturesDir?: string;
  /** Eksplisitt Kassalapp-nøkkel (test/live). Default: leses fra miljøet (KASSALAPP_API_TOKEN). */
  kassalappToken?: string;
  /** Injiserbar fetch for Kassalapp (test). Default: global fetch (live). */
  kassalappFetch?: typeof fetch;
  /** Overstyr Kassalapp-API-basen (test). */
  kassalappBase?: string;
  /**
   * Lukker («fyller») hintet i køen etter en vellykket materialisering (approve, slice 4). Default:
   * sletter raden i `ingredient_gap_hints` via service-role. Injiseres i tester så approve kjøres uten
   * Supabase. Datadetektoren er datadrevet: når dataen er materialisert forsvinner hullet uansett – å
   * lukke hintet fjerner bare den nå-utdaterte «sendt til agentene»-markøren.
   */
  closeGapHint?: (ingredientId: string, dimension: string) => Promise<void>;
  /**
   * Slår opp navnet på en LIVE ingrediens (admin-opprettet, UUID-id) som ikke finnes i fil-korpuset –
   * så «fyll hull»-prompten og det bakte forslaget viser et menneskelig navn, ikke en rå UUID. Default:
   * `SupabaseIngredientRepository.findById` via service-role. Injiseres i tester så CLI-en kjøres uten
   * Supabase; feiler oppslaget (ingen tilkobling) faller `start` trygt tilbake på det id-utledede navnet.
   */
  resolveLiveIngredientName?: (ingredientId: string) => Promise<string | undefined>;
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
    : run.errors.join("; ") || "Ukjent feil.";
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
    ...((overrides.category ?? ingredient?.category)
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

/**
 * Navnet på en LIVE ingrediens (Supabase, UUID-id) som ikke finnes i fil-korpuset. Default: service-
 * role-oppslag mot `SupabaseIngredientRepository`. Kaster aldri: uten Supabase (lokal dev/CI/test)
 * returneres `undefined`, og kalleren faller trygt tilbake på det id-utledede navnet.
 */
async function resolveLiveIngredientName(
  io: AgentCliIo,
  ingredientId: string,
): Promise<string | undefined> {
  if (io.resolveLiveIngredientName) return io.resolveLiveIngredientName(ingredientId);
  // Uten Supabase-konfig (lokal dev/CI/test) gjør vi ingen tilkobling – kalleren faller tilbake på det
  // id-utledede navnet. Samme env-gate som web-lesingen (getLiveIngredients).
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !process.env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  try {
    const repo = SupabaseIngredientRepository.fromSupabaseClient(createSupabaseServerClient());
    const found = await repo.findById(ingredientId);
    return found?.canonicalName ?? undefined;
  } catch {
    return undefined;
  }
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

  await writeJson(workPath(baseDir, SUBSTITUTION_WORKFLOW, key, "suggestions.json"), result.data);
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

/** Lukker hintet i køen (default: sletter raden i `ingredient_gap_hints`); injiserbar i test. */
async function closeGapHint(
  io: AgentCliIo,
  ingredientId: string,
  dimension: string,
): Promise<void> {
  if (io.closeGapHint) return io.closeGapHint(ingredientId, dimension);
  const repo = SupabaseIngredientGapHintRepository.fromSupabaseClient(createSupabaseServerClient());
  await repo.delete(ingredientId, dimension);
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

/** Om hull i dimensjonen fylles av agentkøen (og derfor ikke behandles av løypa her). */
function handledByAgentQueue(io: AgentCliIo, dimension: string): boolean {
  return io.agentQueueDimensions
    ? io.agentQueueDimensions.includes(dimension)
    : isAgentQueueGapDimension(dimension);
}

/** Forklaring når hint ikke lenger behandles her (ADR 0177, trinn A). */
const AGENT_QUEUE_NOTE =
  "Klima, dyrevelferd, næring og pris fylles nå av agentkøen med uavhengig kontroll (ADR 0177); redaktørens hint blir stående som bestilling for agentene.";

function agentQueueRefusal(ingredientId: string, dimension: string): string {
  return `«${ingredientId}» / «${dimension}» behandles ikke her. ${AGENT_QUEUE_NOTE} Hintet er urørt.`;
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
    .filter((h) => h.status === "submitted" && !handledByAgentQueue(io, h.dimension))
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
    return { ok: true, message: `Ingen innsendte «fyll hull»-hint i køen. ${AGENT_QUEUE_NOTE}` };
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
  if (handledByAgentQueue(io, parsedDimension.data)) {
    return { ok: false, message: agentQueueRefusal(ingredientId, parsedDimension.data) };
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
  // Fil-korpuset dekker bare `ing-mvt-*`/pipeline-utkast. En LIVE, admin-opprettet ingrediens har en
  // UUID-id og ligger kun i Supabase – der ville `ingredientNameFromId` gjort UUID-en om til et
  // meningsløst «navn» (både i prompten agenten leser OG i det bakte forslaget admin ser). Slå derfor
  // opp det ekte navnet fra databasen før vi faller tilbake på det id-utledede navnet.
  const liveName = ingredient ? undefined : await resolveLiveIngredientName(io, ingredientId);
  const ingredientName =
    ingredient?.canonicalName ?? liveName ?? ingredientNameFromId(ingredientId);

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
 * Den DETERMINISTISKE kandidaten submit henter for et hull (slice 3b, ADR 0147), bundet per dimensjon.
 *
 * Prinsipp 9: agenten har ALLEREDE gjort sin jobb (valgt `lookupKey` – ren tekst-tolkning). Selve
 * kandidaten hentes her av KODE mot en godkjent kilde i DRY-RUN – aldri av modellen. Formen varierer
 * ærlig per dimensjon: pris gir et kr/kg-TALL direkte; næring/miljø gir et kilde-MATCH/mapping (selve
 * tallet – næringsverdi / kg CO₂e – materialiseres deterministisk først ved godkjenning, slice 4);
 * velferd har ingen egen innhenting her, men peker til det eksisterende kildedyr-sporet (ADR 0138).
 */
export type GapFillAcquisition =
  | {
      dimension: "nutrition";
      source: "matvaretabellen";
      /** `"error"` = innhentingen feilet (nett/katalog) – forslaget bevares uansett, til review. */
      status: NutritionAcquireStatus | "error";
      lookupKey: string;
      /** Kilde-MATCH (ikke tallet – det materialiseres deterministisk ved godkjenning, slice 4). */
      match?: { ingredientId?: string; foodId?: string; foodName?: string; category?: string };
      message: string;
    }
  | {
      dimension: "environment";
      source: "poore-nemecek";
      /** `"error"` = innhentingen feilet (fixture/parsing) – forslaget bevares uansett, til review. */
      status: EnvironmentAcquireResult["status"] | "error";
      lookupKey: string;
      /** P&N-produkt-mappingen (kilde-match); kg CO₂e hentes deterministisk ved godkjenning. */
      product?: string;
      message: string;
    }
  | {
      dimension: "price";
      source: "kassalapp";
      status: PriceAcquireStatus;
      lookupKey: string;
      /** Kandidat kr/kg – et deterministisk tall fra Kassalapp (best-effort, kan mangle). */
      nokPerKg?: number;
      /** «Typisk spenn» (kr/kg) fra sammenlignbare hverdagsvarer (ADR 0080), når et bånd finnes. */
      nokPerKgLow?: number;
      nokPerKgHigh?: number;
      bandSampleSize?: number;
      productName?: string;
      store?: string;
      message: string;
    }
  | {
      dimension: "welfare";
      source: "welfare-rubric";
      /** Velferd gjenbruker det eksisterende kildedyr-sporet (ADR 0138) – ingen egen innhenting her. */
      deferredTo: "welfare-source";
      lookupKey: string;
      message: string;
    };

/**
 * Masse-fakta (tetthet / gram-per-stykk) for ingrediensen, hentet deterministisk fra korpuset (samme
 * kilde som acquire-gaps), så prisomregningen for volum-/stykkvarer (melk/fløte i ml, egg i stk)
 * fungerer. Best-effort: mangler ingrediensen/facts, prises kun rene vektvarer – kaster aldri.
 */
async function resolveMassFacts(
  baseDir: string,
  ingredientId: string,
  io: AgentCliIo,
): Promise<{ densityGramPerMl?: number; gramPerPiece?: number }> {
  try {
    const stores = createFilePipelineStores(baseDir, { now: io.now, createId: io.createId });
    const ingredient = await stores.ingredients.getById(ingredientId);
    if (!ingredient) return {};
    return {
      ...(ingredient.densityGramPerMl !== undefined
        ? { densityGramPerMl: ingredient.densityGramPerMl }
        : {}),
      ...(ingredient.gramPerPiece !== undefined ? { gramPerPiece: ingredient.gramPerPiece } : {}),
    };
  } catch {
    // Korpus-/utkast-oppslag feilet – prising degraderer til rene vektvarer (best-effort).
    return {};
  }
}

/**
 * Kjører dimensjonens eksisterende, kildebelagte innhentings-funksjon med agentens `lookupKey` som
 * søkenavn, og returnerer kandidat-verdien + kilden DETERMINISTISK (prinsipp 9). I dry-run (submit)
 * skrives ingenting; ellers (approve) materialiseres den kildebelagte raden i dimensjonens fixture.
 * Kaster aldri – enhver mangel/feil rapporteres som en status i kandidaten, så submit forblir trygt
 * og forslaget kan gå til review uansett.
 *
 * ADR 0101 (kryssjekk av avlest tall) er IKKE relevant her: agenten leser aldri av et tall fra
 * kildetekst i dette sporet – den velger kun oppslagsnøkkelen, og tallet kommer fra kode mot kilden.
 */
async function acquireGapCandidate(
  context: z.infer<typeof GapFillContextFile>,
  lookupKey: string,
  io: AgentCliIo,
  /**
   * Masse-fakta (tetthet / gram-per-stykk) for ingrediensen, hentet deterministisk fra korpuset (samme
   * kilde og logikk som acquire-gaps). Uten disse kan `runPriceAcquire` ikke regne om volum-/stykkvarer
   * (melk/fløte i ml, egg i stk) til kr/kg, og gyldige priskandidater faller stille til `no_match`.
   */
  massFacts: { densityGramPerMl?: number; gramPerPiece?: number } = {},
  /**
   * `true` (submit): tørrkjør – forhåndsvis kandidaten uten å skrive. `false` (approve): materialisér
   * deterministisk – skriv den kildebelagte raden til dimensjonens fixture (samme kode/kilde som
   * acquire-gaps), så det godkjente forslaget faktisk teller i skåringen (ADR 0147 slice 4).
   */
  dryRun = true,
): Promise<GapFillAcquisition> {
  const dimension = context.dimension;
  if (dimension === "nutrition") {
    // Den live katalogen (`fetchFoodsCatalogue`) og runneren kan kaste (nett/HTTP-feil, malformert
    // fixture). Fang det HER så innhentingen aldri river med seg det allerede validerte forslaget
    // (skrives etter dette kallet) – forslaget bevares og går til review med en «error»-kandidat.
    try {
      const foods = io.foods ?? (await fetchFoodsCatalogue());
      // Samme reserve-kategori som acquire-gaps: matvaregruppe 06 gir bare «annet», så P&N-produktet
      // (f.eks. «Root Vegetables») brukes som reserve-kategori når gruppe-utledningen faller til «annet».
      const suggestedProduct = suggestPooreNemecekProduct(lookupKey);
      const categoryFallback = suggestedProduct
        ? pooreNemecekProductCategory(suggestedProduct)
        : undefined;
      const nutrition = await runNutritionAcquire({
        foods,
        name: lookupKey,
        ...(categoryFallback ? { categoryFallback } : {}),
        dryRun,
        ...(io.nutritionFixturesDir ? { fixturesDir: io.nutritionFixturesDir } : {}),
      });
      const match =
        nutrition.status === "acquired" || nutrition.status === "already_present"
          ? {
              ...(nutrition.ingredientId ? { ingredientId: nutrition.ingredientId } : {}),
              ...(nutrition.foodId ? { foodId: nutrition.foodId } : {}),
              ...(nutrition.foodName ? { foodName: nutrition.foodName } : {}),
              ...(nutrition.category ? { category: nutrition.category } : {}),
            }
          : undefined;
      return {
        dimension: "nutrition",
        source: "matvaretabellen",
        status: nutrition.status,
        lookupKey,
        ...(match ? { match } : {}),
        message: nutrition.message,
      };
    } catch (error) {
      return {
        dimension: "nutrition",
        source: "matvaretabellen",
        status: "error",
        lookupKey,
        message: `Ernærings-innhenting feilet: ${error instanceof Error ? error.message : String(error)} (forslaget bevares, til review).`,
      };
    }
  }
  if (dimension === "environment") {
    // runEnvironmentAcquire leser en fixture (JSON.parse kan kaste) – fang HER av samme grunn som over.
    try {
      // context.category er en fri streng i kontekst-fila; valider den mot IngredientCategory før bruk
      // (ellers utledes produktet fra navnet alene, som runEnvironmentAcquire uansett faller tilbake på).
      const category = IngredientCategory.safeParse(context.category);
      const env = runEnvironmentAcquire({
        ingredientId: context.ingredientId,
        name: lookupKey,
        ...(category.success ? { category: category.data } : {}),
        dryRun,
        ...(io.impactFixturesDir ? { fixturesDir: io.impactFixturesDir } : {}),
      });
      return {
        dimension: "environment",
        source: "poore-nemecek",
        status: env.status,
        lookupKey,
        ...(env.product ? { product: env.product } : {}),
        message: env.message,
      };
    } catch (error) {
      return {
        dimension: "environment",
        source: "poore-nemecek",
        status: "error",
        lookupKey,
        message: `Miljø-innhenting feilet: ${error instanceof Error ? error.message : String(error)} (forslaget bevares, til review).`,
      };
    }
  }
  if (dimension === "price") {
    // Best-effort (ADR 0089/0090): uten nøkkel returnerer runneren `no_token` uten nettverkskall.
    const kassalappToken = io.kassalappToken ?? process.env.KASSALAPP_API_TOKEN?.trim();
    let price: PriceAcquireResult;
    try {
      price = await runPriceAcquire({
        ingredientId: context.ingredientId,
        name: lookupKey,
        // Volum-/stykkvarer trenger tetthet/gram-per-stykk for kr/kg-omregningen (samme som acquire-gaps).
        ...(massFacts.densityGramPerMl !== undefined
          ? { densityGramPerMl: massFacts.densityGramPerMl }
          : {}),
        ...(massFacts.gramPerPiece !== undefined ? { gramPerPiece: massFacts.gramPerPiece } : {}),
        ...(kassalappToken ? { apiToken: kassalappToken } : {}),
        ...(io.kassalappFetch ? { fetchImpl: io.kassalappFetch } : {}),
        ...(io.kassalappBase ? { base: io.kassalappBase } : {}),
        dryRun,
        ...(io.priceFixturesDir ? { fixturesDir: io.priceFixturesDir } : {}),
      });
    } catch (error) {
      // runPriceAcquire skal aldri kaste; defensiv – pris forblir best-effort.
      price = {
        status: "error",
        ingredientId: context.ingredientId,
        message: `Pris kunne ikke hentes: ${error instanceof Error ? error.message : String(error)} (best-effort hopp).`,
      };
    }
    return {
      dimension: "price",
      source: "kassalapp",
      status: price.status,
      lookupKey,
      ...(price.nokPerKg !== undefined ? { nokPerKg: price.nokPerKg } : {}),
      ...(price.nokPerKgLow !== undefined ? { nokPerKgLow: price.nokPerKgLow } : {}),
      ...(price.nokPerKgHigh !== undefined ? { nokPerKgHigh: price.nokPerKgHigh } : {}),
      ...(price.bandSampleSize !== undefined ? { bandSampleSize: price.bandSampleSize } : {}),
      ...(price.productName ? { productName: price.productName } : {}),
      ...(price.store ? { store: price.store } : {}),
      message: price.message,
    };
  }
  // welfare: ingen egen innhenting – gjenbruk det eksisterende kildedyr-sporet (ADR 0138), ikke duplisér.
  return {
    dimension: "welfare",
    source: "welfare-rubric",
    deferredTo: "welfare-source",
    lookupKey,
    message:
      `Velferd innhentes via det eksisterende kildedyr-sporet (ADR 0138). Kjør ` +
      `«pnpm agent welfare-source start --ingredient ${context.ingredientId}» (kildedyr «${lookupKey}»), ` +
      `svar, og «… submit» – der bygges velferds-skåren deterministisk fra rubrikken.`,
  };
}

/** Kort, menneskelesbar oppsummering av den deterministiske kandidaten (for submit-meldingen). */
function describeAcquisition(acq: GapFillAcquisition): string {
  switch (acq.dimension) {
    case "nutrition":
      return acq.match
        ? `Matvaretabellen-treff: ${acq.match.foodName ?? acq.match.foodId ?? acq.lookupKey} → ` +
            `${acq.match.ingredientId ?? "?"}` +
            `${acq.match.category ? ` [${acq.match.category}]` : ""}. Næringstallene materialiseres ` +
            `deterministisk ved godkjenning.`
        : `Ingen entydig Matvaretabellen-treff (${acq.status}): ${acq.message}`;
    case "environment":
      return acq.product
        ? `P&N-produkt: «${acq.product}». Miljøtallet (kg CO₂e) hentes deterministisk ved godkjenning.`
        : `Ingen trygg P&N-mapping (${acq.status}): ${acq.message}`;
    case "price":
      return acq.nokPerKg !== undefined
        ? `Kandidatpris: ${acq.nokPerKg} kr/kg` +
            `${
              acq.nokPerKgLow !== undefined && acq.nokPerKgHigh !== undefined
                ? ` (typisk ${acq.nokPerKgLow}–${acq.nokPerKgHigh} kr/kg fra ${acq.bandSampleSize ?? "?"} varer)`
                : ""
            }` +
            `${acq.productName ? ` [${acq.productName}${acq.store ? ` – ${acq.store}` : ""}]` : ""} ` +
            `(Kassalapp, best-effort).`
        : `Ingen kandidatpris (${acq.status}): ${acq.message}`;
    case "welfare":
      return acq.message;
  }
}

/**
 * `agent gap-fill submit --ingredient <id> --dimension <dim>`: mater svar-filen gjennom `suggestGapFill`
 * via ekko-klienten (bundet til ingrediensen + dimensjonen), kjører den DETERMINISTISKE innhentingen med
 * agentens oppslagsnøkkel (dry-run), og skriver et sporbart forslags-artefakt med kandidat-verdien.
 *
 * «Usikker» (lookupKey = null) innhentes ALDRI – hullet forblir til admin. Ved en oppslagsnøkkel henter
 * koden kandidat-verdien + kilden deterministisk (prinsipp 9: tallet kommer aldri fra modellen) og legger
 * den på forslaget. Persisterer ingenting til skåringen – forslaget går gjennom review (ADR 0113, slice 4).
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
  if (handledByAgentQueue(io, parsedDimension.data)) {
    return { ok: false, message: agentQueueRefusal(ingredientId, parsedDimension.data) };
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

  // Den DETERMINISTISKE innhentingen (slice 3b): kjør dimensjonens kildebelagte funksjon i dry-run med
  // agentens oppslagsnøkkel og legg kandidat-verdien + kilden på forslaget. Tallet kommer fra kode mot en
  // godkjent kilde – aldri fra modellen (prinsipp 9). Persisterer ingenting i skåringen (review, slice 4).
  const massFacts = await resolveMassFacts(baseDir, ingredientId, io);
  const acquisition = await acquireGapCandidate(context, suggestion.lookupKey, io, massFacts);
  await writeJson(workPath(baseDir, GAP_FILL_WORKFLOW, key, "suggestion.json"), {
    ...result.data,
    acquisition,
  });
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
      `  Deterministisk kandidat: ${describeAcquisition(acquisition)}\n` +
      `  Lagret: ${workPath(baseDir, GAP_FILL_WORKFLOW, key, "suggestion.json")} ` +
      `(modell-vurdering + deterministisk kandidat).\n` +
      `  NESTE: gjennomgå forslaget og godkjenn med «pnpm agent gap-fill approve --ingredient ` +
      `${ingredientId} --dimension ${context.dimension}» – da materialiseres dataen deterministisk ` +
      `og teller i skåringen (ADR 0147 slice 4).` +
      sourceNote,
  };
}

/** Ble den kildebelagte raden faktisk materialisert (skrevet/finnes allerede) for denne dimensjonen? */
function acquisitionMaterialized(acq: GapFillAcquisition): boolean {
  switch (acq.dimension) {
    case "nutrition":
    case "environment":
    case "price":
      return acq.status === "acquired" || acq.status === "already_present";
    case "welfare":
      // Velferd materialiseres i kildedyr-sporet (ADR 0138), aldri her.
      return false;
  }
}

/**
 * `agent gap-fill approve --ingredient <id> --dimension <dim>`: GODKJENNER et gap-fill-forslag (ADR 0147
 * slice 4). Leser det sporbare forslags-artefaktet fra submit, kjører SAMME deterministiske innhenting på
 * EKTE (ikke dry-run) med agentens oppslagsnøkkel – som skriver den kildebelagte raden til dimensjonens
 * fixture, så dataen faktisk teller i skåringen (prinsipp 9: tallet fra kode mot godkjent kilde) – og
 * lukker hintet i køen.
 *
 * Velferd materialiseres IKKE her: den gjenbruker det eksisterende kildedyr-sporet (agent welfare-source,
 * ADR 0138). For velferd peker approve dit og lar hintet stå (det lukkes når velferd faktisk innhentes der).
 * «Usikker» (lookupKey = null) kan aldri godkjennes. Feiler materialiseringen (mangler nøkkel/treff),
 * lukkes hintet ALDRI – forslaget forblir til ny vurdering.
 */
export async function handleGapFillApprove(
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
  if (handledByAgentQueue(io, parsedDimension.data)) {
    return { ok: false, message: agentQueueRefusal(ingredientId, parsedDimension.data) };
  }
  const key = gapFillKey(ingredientId, parsedDimension.data);

  const contextText = await readMaybe(workPath(baseDir, GAP_FILL_WORKFLOW, key, "context.json"));
  const suggestionText = await readMaybe(
    workPath(baseDir, GAP_FILL_WORKFLOW, key, "suggestion.json"),
  );
  if (contextText === undefined || suggestionText === undefined) {
    return {
      ok: false,
      message:
        `Fant ingen klargjort forslag for «${ingredientId}» / «${dimension}». ` +
        `Kjør «agent gap-fill start» + «… submit» først (submit skriver forslags-artefaktet).`,
    };
  }
  // Artefaktene er maskin-skrevet, men kan være korrupte (avbrutt skriving/håndredigert). Parse trygt
  // så en ødelagt fil gir en tydelig melding, ikke en uhåndtert stacktrace. Valideringen binder dessuten
  // forslaget til hullet vi godkjenner (feil ingrediens/dimensjon avvises deterministisk).
  let context: z.infer<typeof GapFillContextFile>;
  let lookupKey: string | null;
  try {
    context = GapFillContextFile.parse(JSON.parse(contextText));
    const stored = gapFillSuggestionSchemaFor(ingredientId, parsedDimension.data).parse(
      JSON.parse(suggestionText),
    );
    lookupKey = stored.suggestion.lookupKey;
  } catch (error) {
    return {
      ok: false,
      message:
        `Forslags-artefaktet for «${ingredientId}» / «${dimension}» er ugyldig: ` +
        `${error instanceof Error ? error.message : String(error)}\n` +
        `  Kjør «agent gap-fill submit» på nytt for å skrive det ferskt.`,
    };
  }

  if (lookupKey === null) {
    return {
      ok: false,
      message:
        `Kan ikke godkjenne et «usikkert» forslag (ingen oppslagsnøkkel) for «${context.ingredientName}» ` +
        `(${ingredientId}) / ${parsedDimension.data}. Hullet forblir til admin.`,
    };
  }

  // Velferd: ingen egen materialisering – rut til kildedyr-sporet og la hintet stå (lukkes der).
  if (parsedDimension.data === "welfare") {
    return {
      ok: true,
      message:
        `Velferd godkjennes ikke her. Materialisér via kildedyr-sporet (ADR 0138):\n` +
        `  «pnpm agent welfare-source start --ingredient ${ingredientId}» (kildedyr «${lookupKey}»), ` +
        `svar, og «… submit».\n` +
        `  Hintet lukkes når velferd faktisk er innhentet der.`,
    };
  }

  const massFacts = await resolveMassFacts(baseDir, ingredientId, io);

  // Nærings-vakt: `runNutritionAcquire` avleder ingrediens-id fra den MATCHEDE matvaren, ikke fra hullets
  // ingrediens (miljø/pris nøkler derimot på `context.ingredientId`). Den fyller derfor hullet KUN når den
  // avledede id-en er nettopp vår ingrediens. Forhåndssjekk med en dry-run og skriv ALDRI et urelatert
  // korpus-innslag – ellers ville hullet på VÅR ingrediens stått ufylt mens et annet innslag ble skrevet
  // og hintet feilaktig lukket (en eksisterende ingrediens får næring via kanonisering/datalån, ADR 0130).
  if (parsedDimension.data === "nutrition") {
    const preview = await acquireGapCandidate(context, lookupKey, io, massFacts, true);
    const matchedId = preview.dimension === "nutrition" ? preview.match?.ingredientId : undefined;
    if (matchedId !== ingredientId) {
      await writeJson(workPath(baseDir, GAP_FILL_WORKFLOW, key, "approval.json"), {
        ingredientId,
        dimension: parsedDimension.data,
        lookupKey,
        acquisition: preview,
      });
      return {
        ok: false,
        message:
          `IKKE MATERIALISERT: ${describeAcquisition(preview)}\n` +
          `  Oppslaget «${lookupKey}» ${
            matchedId
              ? `traff en ANNEN korpus-ingrediens (${matchedId})`
              : "ga ingen entydig Matvaretabellen-ingrediens"
          } enn hullets (${ingredientId}). Nærings-innhentingen avleder id fra matvaren; en eksisterende ` +
          `ingrediens får næring via kanonisering/datalån (ADR 0130), ikke ved å skrive et nytt ` +
          `korpus-innslag. Hintet lukkes ikke.`,
      };
    }
  }

  // Materialisér DETERMINISTISK: samme innhenting som submit, men på ekte (dryRun = false) – skriver den
  // kildebelagte raden til dimensjonens fixture. Tallet kommer fra kode mot en godkjent kilde (prinsipp 9).
  const acquisition = await acquireGapCandidate(context, lookupKey, io, massFacts, false);
  await writeJson(workPath(baseDir, GAP_FILL_WORKFLOW, key, "approval.json"), {
    ingredientId,
    dimension: parsedDimension.data,
    lookupKey,
    acquisition,
  });

  if (!acquisitionMaterialized(acquisition)) {
    // Ikke materialisert (mangler nøkkel/treff/feil): IKKE lukk hintet – forslaget forblir til vurdering.
    return {
      ok: false,
      message:
        `IKKE MATERIALISERT: ${describeAcquisition(acquisition)}\n` +
        `  Hintet lukkes ikke – rett opp (f.eks. Kassalapp-nøkkel / annet oppslag) og prøv igjen, ` +
        `eller avvis forslaget.`,
    };
  }

  // Lukk hintet i køen (dataen er nå materialisert; datadetektoren ser hullet som fylt).
  let hintNote: string;
  try {
    await closeGapHint(io, ingredientId, parsedDimension.data);
    hintNote = "Hintet er lukket i køen.";
  } catch (error) {
    // Materialiseringen står; kun hint-lukkingen feilet (f.eks. Supabase nede). Ikke en hard-feil.
    hintNote =
      `ADVARSEL: dataen er materialisert, men hintet kunne ikke lukkes ` +
      `(${error instanceof Error ? error.message : String(error)}). Lukk det manuelt ved behov.`;
  }

  return {
    ok: true,
    message:
      `GODKJENT: «${context.ingredientName}» (${ingredientId}) / ${parsedDimension.data}.\n` +
      `  ${describeAcquisition(acquisition)}\n` +
      `  ${hintNote}\n` +
      `  Husk å committe den oppdaterte fixturen (${acquisition.source}) – web skårer live, så effekten ` +
      `slår inn ved neste deploy (intet bundle-steg for skåringen).`,
  };
}

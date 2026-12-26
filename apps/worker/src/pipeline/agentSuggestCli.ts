import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  buildWelfareSourceFromSuggestion,
  Ingredient,
  IngredientCategory,
  welfareAnimalRejection,
  welfareRubricMissingReason,
} from "@etisk-mat/domain";
import type { ProvenanceRun } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  welfareSourceClassificationPrompt,
  type WelfareSourceClassificationContext,
} from "@etisk-mat/prompts";
import { createStubModelClient, type ModelClient } from "@etisk-mat/agents";
import {
  NON_NORWEGIAN_DAIRY_IDS,
  pipelineWelfareEvidenceByIngredientId,
  runWelfareAcquire,
} from "@etisk-mat/impact";
import { ANIMAL_WELFARE_CATEGORIES } from "./acquireGapsCli";
import { createFilePipelineStores } from "./fileStores";
import { suggestWelfareSource } from "../workflows/suggestWelfareSource";

/**
 * Fil-håndtrykk for kildedyr-klassifiseringen `suggestWelfareSource` (ADR 0138/0140, bygger på ADR 0053).
 *
 * CLI-en speiler import-pipelinens håndtrykk (`pipelineCli.ts`): `start` skriver den EKSAKTE versjonerte
 * prompten til en fil, utføreren (Claude-prosjektet, INGEN API-nøkkel) skriver svaret til en svar-fil, og
 * `submit` mater svaret gjennom workflowen via en ekko-`ModelClient`. Dermed kjøres NØYAKTIG samme
 * Zod-validering, bundne skjema (rett ingrediens) og `ProvenanceRun`-bygging som med en direkte API-klient.
 *
 * Prinsipp 9: modellen tolker KUN tekst (hvilket kildedyr). Velferdstallene er deterministiske og
 * produseres aldri av modellen. Et entydig, validert forslag persisteres deterministisk via
 * `runWelfareAcquire`; et «usikker»-forslag (sourceAnimal=null) auto-persisteres ALDRI – hullet blir
 * stående for agentkøen (missing_welfare, ADR 0135/0177).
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
    .filter((i) => welfareRubricMissingReason(i) === null)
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

  // Samme regler som lagringen på nettstedet (#760): storfe til kjøtt har ingen rubrikk, og melkeku er feil dyr.
  const category = IngredientCategory.safeParse(context.category).data;
  const rejection =
    (category && welfareRubricMissingReason({ canonicalName: context.name, category })) ??
    welfareAnimalRejection(category, suggestion.sourceAnimal);
  if (rejection) return { ok: false, message: `AVVIST: «${context.name}». ${rejection}` };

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

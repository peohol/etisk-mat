// Seed-/forberedelsesfunksjon for det PUBLISERTE korpuset (oppskrifter + ingredienser) – ADR 0133.
//
// De publiserte oppskriftene bor som filer i pipeline-køen (`data/pipeline/`). Denne modulen skriver
// HELE det publiserte korpuset til repository-laget, slik at databasen blir fasit (steg 1 i overgangen
// mot at web leser oppskrifter/ingredienser live fra DB – fullført i ADR 0141–0143, der web-oppskrifts-
// bundlet er pensjonert og web leser live herfra).
//
// Mønsteret speiler eksempeloppskrift-seeden (`exampleRecipesSeed.ts`): rene `prepare…`-funksjoner
// bygger validerte domeneobjekter og remapper fixture-id-er (+ referanser) til deterministiske
// UUID-er (samme namespace/`mapId` som de andre dev-seedene), og en `seed…`-funksjon skriver dem via
// injiserte repository-porter i FK-trygg rekkefølge. Ingen nettverkskall her: oppskriftene/utkastene
// leses fra disk (`loadPipelineCorpus`, injiserbar), og Matvaretabellen-korpuset (FK-grunnlaget for
// `ing-mvt-*`-linjene) kommer fra den eksisterende, idempotente testimporten.
//
// Forskjellen fra eksempel-seeden: dette er EKTE, PUBLISERTE data (`status: "published"`,
// `isExampleData: false`) – ikke eksempeldata. Domeneskjemaet håndhever at publiserte oppskrifter har
// kilde; invariantsjekken under håndhever i tillegg at hver oppskriftslinje peker på en ingrediens som
// faktisk seedes (Matvaretabellen-korpuset eller et pipeline-utkast), slik at dry-run/in-memory fanger
// dangling FK-er før vi treffer Supabase.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  catalogReadiness,
  heldRecipeIds,
  Ingredient,
  Recipe,
  RecipeAdaptation,
  RecipeCandidate,
  SourceMetadata,
  SourceRecord,
  type CatalogGate,
  type CatalogReadiness,
} from "@etisk-mat/domain";
import { INGREDIENT_DATA_BORROWS } from "@etisk-mat/matvaretabellen";
import { findSourceRecord } from "@etisk-mat/sources";
import type { Repository } from "../types";
import { identityIdMapper, type IdMapper } from "./idMapping";
import { persistPhase, type SeedPhaseResult } from "./matvaretabellen";
import {
  seedMatvaretabellenTestImport,
  type MatvaretabellenSeedRepositories,
  type SeedMatvaretabellenResult,
} from "./seedMatvaretabellenTestImport";

// packages/repository/src/import -> repo-rot er fire nivåer opp (samme som migrate/devMigrate.ts).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../..");

/** Standardkatalogen for den fil-baserte pipeline-køen (`data/pipeline` i repo-rota). */
export function defaultPipelineDir(): string {
  return path.join(REPO_ROOT, "data", "pipeline");
}

/**
 * Filnavnet for allowlisten som styrer HVILKE publiserte oppskrifter som projiseres til den
 * offentlige live-katalogen (ADR 0157). Speilet i workeren (`fileStores.ts`, `appendToLiveCatalogAllowlist`).
 */
export const LIVE_CATALOG_ALLOWLIST_FILE = "live-catalog-allowlist.json";

/**
 * Leser live-katalog-allowlisten (ADR 0157): settet med oppskrifts-id-er som er godkjent for den
 * offentlige katalogen. Kun disse projiseres av `seed:published-corpus`. Filen er permanent versjonert
 * (`data/pipeline/live-catalog-allowlist.json`) og fylles av pipelinen når en oppskrift publiseres.
 *
 * Fail-closed: mangler filen eller er den ugyldig, returneres et TOMT sett (ingenting projiseres) –
 * aldri «alle», slik at et stray seed-kjør ikke kan gjenopplive spøkelses-oppskrifter. Ren mht.
 * nettverk (kun filsystem).
 */
export function loadLiveCatalogAllowlist(pipelineDir: string = defaultPipelineDir()): Set<string> {
  const file = path.join(pipelineDir, LIVE_CATALOG_ALLOWLIST_FILE);
  if (!existsSync(file)) return new Set();
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    const ids =
      parsed !== null && typeof parsed === "object" && "recipeIds" in parsed
        ? (parsed as { recipeIds: unknown }).recipeIds
        : undefined;
    if (!Array.isArray(ids)) return new Set();
    return new Set(ids.filter((id): id is string => typeof id === "string"));
  } catch {
    return new Set();
  }
}

// --- Innlesing fra disk (eneste I/O; injiserbar i test) ---

/** Rådata fra pipeline-køen, før validering/remapping. */
export interface RawPipelineCorpus {
  /** Rå `Recipe`-objekter (allerede pakket ut av `{ recipe, … }`-konvolutten). */
  recipes: unknown[];
  /** Rå `Ingredient`-utkast (pipeline-kanoniseringen, f.eks. limesaft/kajennepepper). */
  ingredientDrafts: unknown[];
  /** Oppskrifter siste kjøring holdt tilbake eller ikke er ferdig med (utledet av kandidatene). */
  heldRecipeIds?: ReadonlySet<string>;
  /** Oppskrifter som er tatt ut av bruk. Nettstedet skjuler dem, og raden blir stående som historikk. */
  withdrawnRecipeIds?: ReadonlySet<string>;
  /** Ingrediensene i tilpasningene, så dataene kan fylles før oppskriftene tar dem i bruk (ADR 20270102-vftf). */
  adaptedIngredientIds?: ReadonlySet<string>;
}

function readJsonDir(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .flatMap((name) => {
      try {
        return [JSON.parse(readFileSync(path.join(dir, name), "utf8"))];
      } catch {
        return [];
      }
    });
}

/**
 * Leser de publiserte oppskriftene + ingrediens-utkastene fra pipeline-køen på disk. Ren mht.
 * nettverk (kun filsystem). Oppskriftsfilene pakkes ut av `{ recipe, … }`-konvolutten; selve
 * publiserings-filtreringen + valideringen skjer i `preparePublishedCorpusSeed`.
 */
export function loadPipelineCorpus(pipelineDir: string = defaultPipelineDir()): RawPipelineCorpus {
  const recipes = readJsonDir(path.join(pipelineDir, "recipes")).flatMap((raw) => {
    if (raw !== null && typeof raw === "object" && "recipe" in raw) {
      return [(raw as { recipe: unknown }).recipe];
    }
    return [];
  });
  const ingredientDrafts = readJsonDir(path.join(pipelineDir, "ingredients"));
  const candidates = readJsonDir(path.join(pipelineDir, "candidates")).flatMap((raw) => {
    const parsed = RecipeCandidate.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  const withdrawnRecipeIds = new Set(
    candidates.flatMap(({ status, recipeId }) =>
      status === "rejected" && recipeId !== undefined ? [recipeId] : [],
    ),
  );
  return {
    recipes,
    ingredientDrafts,
    heldRecipeIds: heldRecipeIds(candidates),
    withdrawnRecipeIds,
    adaptedIngredientIds: new Set(
      readJsonDir(path.join(pipelineDir, "adaptations")).flatMap((raw) => {
        const parsed = RecipeAdaptation.safeParse(raw);
        return parsed.success
          ? [
              ...parsed.data.changes.flatMap(({ lines }) =>
                lines.map(({ ingredientId }) => ingredientId),
              ),
              // Også de som står uendret fra kilden, og derfor ikke er i noen endring (#1163).
              ...parsed.data.newIngredients.map(({ id }) => id),
            ]
          : [];
      }),
    ),
  };
}

/** Grunnlaget for `catalogReadiness`. Ugyldige oppskriftsfiler hoppes over. */
function catalogGate(raw: RawPipelineCorpus, allowlist?: ReadonlySet<string>): CatalogGate {
  const recipes = raw.recipes.flatMap((value) => {
    const parsed = Recipe.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
  return {
    recipesById: new Map(recipes.map((recipe) => [recipe.id, recipe])),
    allowlist,
    heldRecipeIds: raw.heldRecipeIds,
  };
}

/** Oppslag i pipeline-køen på disk: er oppskriften klar for katalogen, og hva heter den. */
export interface CatalogReadinessLookup {
  readinessOf: (recipeId: string) => CatalogReadiness;
  titleOf: (recipeId: string) => string;
  /** Adressen oppskriften har på nettstedet. */
  slugOf: (recipeId: string) => string | undefined;
  /** Når versjonen i køen sist ble endret. */
  updatedAtOf: (recipeId: string) => string | undefined;
}

export function loadCatalogReadiness(
  pipelineDir: string = defaultPipelineDir(),
): CatalogReadinessLookup {
  const gate = catalogGate(loadPipelineCorpus(pipelineDir), loadLiveCatalogAllowlist(pipelineDir));
  return {
    readinessOf: (recipeId) => catalogReadiness(recipeId, gate),
    titleOf: (recipeId) => gate.recipesById.get(recipeId)?.title ?? recipeId,
    slugOf: (recipeId) => gate.recipesById.get(recipeId)?.slug,
    updatedAtOf: (recipeId) => gate.recipesById.get(recipeId)?.updatedAt,
  };
}

// --- Datahull (ADR 0190) ---

/**
 * Måler hva oppskriftene mangler før de kan vises, som tekst per fixture-id. Nettappen eier målingen, den samme
 * «Gjør synlig» bruker. En oppskrift uten oppføring er ikke målt, og regnes ikke som klar.
 */
export type LoadRecipeDataGaps = (
  recipeIds: readonly string[],
) => Promise<ReadonlyMap<string, readonly string[]>>;

/** En oppskrift på allowlisten som seeden ikke skriver. */
export interface SkippedCatalogRecipe {
  recipeId: string;
  title: string;
  reason: string;
}

/**
 * Holder tilbake oppskriftene på allowlisten som har åpne datahull (ADR 0190), og dermed også rettene som bruker
 * dem. Gir køen seeden kan skrive, og alt på allowlisten som ikke blir skrevet, med grunnen.
 */
export async function holdBackDataGaps(
  raw: RawPipelineCorpus,
  allowlist: ReadonlySet<string>,
  loadDataGaps: LoadRecipeDataGaps,
): Promise<{ raw: RawPipelineCorpus; skipped: SkippedCatalogRecipe[] }> {
  const gate = catalogGate(raw, allowlist);
  const readyIds = [...allowlist].filter((id) => catalogReadiness(id, gate).status === "ready");
  const gaps = await loadDataGaps(readyIds);
  const gapReasons = new Map(
    readyIds.flatMap((id): [string, string][] => {
      const missing = gaps.get(id);
      if (missing === undefined) return [[id, "datagrunnlaget kunne ikke måles"]];
      return missing.length > 0 ? [[id, `mangler data: ${missing.join("; ")}`]] : [];
    }),
  );
  const held = new Set([...(raw.heldRecipeIds ?? []), ...gapReasons.keys()]);

  const titleOf = (id: string) => gate.recipesById.get(id)?.title ?? id;
  const reasonFor = (id: string): string | undefined => {
    const readiness = catalogReadiness(id, { ...gate, heldRecipeIds: held });
    switch (readiness.status) {
      case "ready":
        return undefined;
      case "waiting_for_sub_recipe":
        return `venter på ${readiness.waitingFor.map(titleOf).join(", ")}`;
      case "not_found":
        return "finnes ikke i køen";
      default:
        return gapReasons.get(id) ?? "ikke ferdig, eller holdt tilbake i siste kjøring";
    }
  };
  const skipped = [...allowlist].flatMap((recipeId) => {
    const reason = reasonFor(recipeId);
    return reason === undefined ? [] : [{ recipeId, title: titleOf(recipeId), reason }];
  });
  return { raw: { ...raw, heldRecipeIds: held }, skipped };
}

// --- Forberedelse (ren; ingen I/O) ---

/** Ferdig forberedte, (eventuelt) remappede objekter klare for skriving. */
export interface PreparedPublishedCorpusSeed {
  /** Kilde-records oppskriftenes snapshots peker på (FK-mål for `source_snapshots.source_record_id`). */
  sourceRecords: SourceRecord[];
  /** Distinkte kilde-snapshots (én per publisert oppskrift; FK-mål for `recipes.source_snapshot_id`). */
  sourceSnapshots: SourceMetadata[];
  /** Pipeline-ingrediens-utkast (status `draft`; FK-mål for linjer som ikke er Matvaretabellen-korpus). */
  ingredientDrafts: Ingredient[];
  /** De publiserte oppskriftene (`status: "published"`), remappet, uten innebakte skår. */
  recipes: Recipe[];
}

export interface PreparePublishedCorpusOptions {
  /** Map hver fixture-id (entitets-id-er + referanser) til en lagrings-id. Standard: identitet. */
  mapId?: IdMapper;
  /**
   * Live-katalog-allowlist (ADR 0157): når satt, tas KUN publiserte oppskrifter hvis (opprinnelige)
   * id er i settet med – resten hoppes over (de blir ikke projisert til den offentlige katalogen).
   * `undefined` = ingen filtrering (alle publiserte tas med) – for tester og verktøy som vil se hele køen.
   */
  allowlist?: ReadonlySet<string>;
}

function remapSnapshot(meta: SourceMetadata, mapId: IdMapper): SourceMetadata {
  return SourceMetadata.parse({
    ...meta,
    id: mapId(meta.id),
    sourceRecordId: meta.sourceRecordId !== undefined ? mapId(meta.sourceRecordId) : undefined,
  });
}

/**
 * Bygger og (eventuelt) remapper hele det publiserte korpuset UTEN å skrive noe. Ren funksjon –
 * ingen nettverk, ingen DB. Kun oppskrifter med `status: "published"` tas med; alle id-er +
 * referanser (oppskrifts-id, kilde-snapshot, kilde-record, linje-ingrediens) remappes med SAMME
 * `mapId`, slik at linjene treffer radene Matvaretabellen-importen og utkast-seedingen skriver.
 */
export function preparePublishedCorpusSeed(
  raw: RawPipelineCorpus,
  options: PreparePublishedCorpusOptions = {},
): PreparedPublishedCorpusSeed {
  const mapId = options.mapId ?? identityIdMapper;

  const ingredientDrafts = raw.ingredientDrafts.map((draft) => {
    const parsed = Ingredient.parse(draft);
    return Ingredient.parse({
      ...parsed,
      id: mapId(parsed.id),
      evidenceIds: parsed.evidenceIds.map(mapId),
    });
  });

  // Kun oppskrifter som er klare for katalogen, med alle underoppskriftene sine (ADR 0157, #775). Resten
  // hoppes stille over; de hører ikke hjemme i det publiserte korpuset.
  const gate = catalogGate(raw, options.allowlist);
  const publishedRaw = [...gate.recipesById.values()].filter(
    ({ id }) => catalogReadiness(id, gate).status === "ready",
  );

  const recipes = publishedRaw.map((recipe) =>
    Recipe.parse({
      ...recipe,
      id: mapId(recipe.id),
      // Bevar den opprinnelige fixture-id-en som ekstern identitet (ADR 0144): `id` remappes til
      // UUIDv5, men web nøkler overlegg på fixture-id-en, og live-lese-broen leser denne kolonnen.
      externalId: recipe.id,
      source: remapSnapshot(recipe.source, mapId),
      ingredients: recipe.ingredients.map((line) => ({
        ...line,
        ingredientId: mapId(line.ingredientId),
        ...(line.subRecipeId !== undefined ? { subRecipeId: mapId(line.subRecipeId) } : {}),
      })),
      // Oppskriftsskårer persisteres ikke (re-beregnes deterministisk; jf. SupabaseRecipeRepository
      // og kartleggingen om at lagrede skårverdier blir utdaterte).
      scores: [],
    }),
  );

  const snapshotsById = new Map<string, SourceMetadata>();
  const recordIds = new Set<string>();
  for (const recipe of publishedRaw) {
    const snapshot = remapSnapshot(recipe.source, mapId);
    if (!snapshotsById.has(snapshot.id)) snapshotsById.set(snapshot.id, snapshot);
    if (recipe.source.sourceRecordId !== undefined) recordIds.add(recipe.source.sourceRecordId);
  }

  const sourceRecords = [...recordIds].flatMap((fixtureId) => {
    const record = findSourceRecord(fixtureId);
    return record !== undefined ? [SourceRecord.parse({ ...record, id: mapId(fixtureId) })] : [];
  });

  return {
    sourceRecords,
    sourceSnapshots: [...snapshotsById.values()],
    ingredientDrafts,
    recipes,
  };
}

// --- Seeding (skriver via injiserte repositoryer) ---

/** Repositoryene seed-funksjonen trenger: Matvaretabellen-settet + oppskrifter. */
export interface PublishedCorpusSeedRepositories extends MatvaretabellenSeedRepositories {
  recipes: Repository<Recipe>;
}

export type PublishedCorpusEntityKind =
  "sourceRecord" | "sourceSnapshot" | "ingredientDraft" | "recipe";

export interface SeedPublishedCorpusResult {
  prepared: PreparedPublishedCorpusSeed;
  /** Resultatet av den forutgående Matvaretabellen-importen (FK-grunnlag for `ing-mvt-*`-linjene). */
  matvaretabellen?: SeedMatvaretabellenResult;
  /** Fasene i skriverekkefølge (kilde-records → snapshots → utkast → oppskrifter). */
  phases: SeedPhaseResult<PublishedCorpusEntityKind>[];
  /**
   * Antall oppskrifter som ble SLETTET fra databasen fordi de ikke lenger står på allowlisten
   * (ADR 0157-avstemming). Kun >0 når en allowlist er i bruk og DB hadde overflødige oppskrifter.
   */
  recipesRemoved: number;
  /** Invariant-/importfeil (tom = alt OK). Ved feil skrives ingen oppskrifter/utkast. */
  errors: string[];
  /** True bare hvis korpus-fasene faktisk ble skrevet uten feil. */
  wrote: boolean;
}

/**
 * Invarianter for det publiserte korpuset: oppskrifter er published + ekte (ikke eksempeldata) + har
 * kilde-snapshot som seedes; utkast er ikke published; ingen oppskriftslinje peker på en ingrediens
 * som ikke finnes etter seeding (Matvaretabellen-korpus eller pipeline-utkast – hard FK i Supabase).
 */
function collectInvariantErrors(
  prepared: PreparedPublishedCorpusSeed,
  matvaretabellenIngredientIds: ReadonlySet<string>,
): string[] {
  const errors: string[] = [];
  const snapshotIds = new Set(prepared.sourceSnapshots.map((snapshot) => snapshot.id));
  const recordIds = new Set(prepared.sourceRecords.map((record) => record.id));
  const draftIds = new Set(prepared.ingredientDrafts.map((ingredient) => ingredient.id));

  for (const ingredient of prepared.ingredientDrafts) {
    if (ingredient.status === "published") {
      errors.push(
        `Ingrediens-utkast "${ingredient.id}" har status published; utkast skal ikke publiseres.`,
      );
    }
  }

  for (const snapshot of prepared.sourceSnapshots) {
    if (snapshot.sourceRecordId !== undefined && !recordIds.has(snapshot.sourceRecordId)) {
      errors.push(
        `Kilde-snapshot "${snapshot.id}" peker på kilde-record "${snapshot.sourceRecordId}" som ikke seedes.`,
      );
    }
  }

  for (const recipe of prepared.recipes) {
    if (recipe.status !== "published") {
      errors.push(`Oppskrift "${recipe.id}" er ikke published (krav for det publiserte korpuset).`);
    }
    if (recipe.isExampleData) {
      errors.push(
        `Oppskrift "${recipe.id}" er eksempeldata; hører ikke til det publiserte korpuset.`,
      );
    }
    if (!snapshotIds.has(recipe.source.id)) {
      errors.push(
        `Oppskrift "${recipe.id}" refererer kilde-snapshot "${recipe.source.id}" som ikke seedes.`,
      );
    }
    for (const line of recipe.ingredients) {
      if (
        !draftIds.has(line.ingredientId) &&
        !matvaretabellenIngredientIds.has(line.ingredientId)
      ) {
        errors.push(
          `Oppskrift "${recipe.id}" refererer ingrediens "${line.ingredientId}" som verken er ` +
            "Matvaretabellen-korpus eller et pipeline-utkast.",
        );
      }
    }
  }
  return errors;
}

export interface SeedPublishedCorpusOptions extends PreparePublishedCorpusOptions {
  /** Rådata fra pipeline-køen (injiserbar; default: les fra disk via `loadPipelineCorpus`). */
  raw?: RawPipelineCorpus;
}

// (allowlist arves fra PreparePublishedCorpusOptions og videreføres til preparePublishedCorpusSeed.)

/**
 * Seeder det publiserte korpuset: kjører Matvaretabellen-testimporten først (FK-grunnlag for
 * `ing-mvt-*`-linjene; idempotent), og skriver deretter kilde-records → kilde-snapshots →
 * ingrediens-utkast → oppskrifter med `upsert` (re-kjøring oppdaterer samme rader). Ved invariant-/
 * importfeil skrives ingen oppskrifter/utkast.
 */
export async function seedPublishedCorpus(
  repositories: PublishedCorpusSeedRepositories,
  options: SeedPublishedCorpusOptions = {},
): Promise<SeedPublishedCorpusResult> {
  const mapId = options.mapId ?? identityIdMapper;
  const raw = options.raw ?? loadPipelineCorpus();
  const prepared = preparePublishedCorpusSeed(raw, { mapId, allowlist: options.allowlist });

  // 1) Matvaretabellen-korpuset (idempotent). Oppskriftenes `ing-mvt-*`-linjer refererer disse.
  const matvaretabellen = await seedMatvaretabellenTestImport(repositories, { mapId });
  const matvaretabellenIngredientIds = new Set(
    matvaretabellen.prepared.importData.ingredients.map((ingredient) => ingredient.id),
  );

  const errors = [
    ...matvaretabellen.persist.errors,
    ...collectInvariantErrors(prepared, matvaretabellenIngredientIds),
  ];
  if (errors.length > 0) {
    return { prepared, matvaretabellen, phases: [], recipesRemoved: 0, errors, wrote: false };
  }

  // 2) Korpus-fasene i FK-trygg rekkefølge (delt med `projectPublishedRecipe`).
  const phases = await persistPreparedCorpus(repositories, prepared);

  // 3) Avstemming (ADR 0157): når en allowlist er i bruk, er den AUTORITATIV for den offentlige
  //    katalogen – ikke bare et upsert-filter. Slett oppskrifter som ligger i databasen men IKKE på
  //    allowlisten, slik at en tom/mindre allowlist faktisk tømmer/krymper live-katalogen og ikke bare
  //    hindrer nye rader. Uten dette holdt fail-closed-garantien kun mot en nettopp tømt database
  //    (Codex-review PR #468): en standalone seed uten forutgående reset, eller en id fjernet fra
  //    listen, ville etterlatt spøkelses-oppskrifter live. Uten allowlist (undefined) rører vi ikke
  //    eksisterende rader – da er seeden bevisst additiv (tester/verktøy som seeder hele køen).
  //    FK-ene til recipe_ingredients/-steps/scores cascader ved sletting (samme som reset-skriptet).
  let recipesRemoved = 0;
  if (options.allowlist !== undefined) {
    //    En oppskrift på listen slettes ikke, heller ikke når siste versjon er holdt tilbake eller venter på en
    //    underoppskrift (#775): da står versjonen som alt er godkjent, urørt. En oppskrift som er tatt ut av bruk,
    //    beholder raden som historikk (ADR 20270102-vftf).
    const keepIds = new Set([...options.allowlist, ...(raw.withdrawnRecipeIds ?? [])].map(mapId));
    const existingRecipes = await repositories.recipes.list();
    for (const existing of existingRecipes) {
      if (!keepIds.has(existing.id)) {
        await repositories.recipes.delete(existing.id);
        recipesRemoved += 1;
      }
    }
  }

  return { prepared, matvaretabellen, phases, recipesRemoved, errors: [], wrote: true };
}

/**
 * Oppskriftene i skriverekkefølge: en underoppskrift kommer før retten som bruker den, ellers stopper
 * fremmednøkkelen `recipe_ingredients.sub_recipe_id`. Rekkefølgen er ellers uendret.
 */
function subRecipesFirst(recipes: readonly Recipe[]): Recipe[] {
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const ordered = new Set<Recipe>();
  const visited = new Set<string>();
  const visit = (recipe: Recipe): void => {
    if (visited.has(recipe.id)) return;
    visited.add(recipe.id);
    for (const { subRecipeId } of recipe.ingredients) {
      const sub = subRecipeId === undefined ? undefined : byId.get(subRecipeId);
      if (sub !== undefined) visit(sub);
    }
    ordered.add(recipe);
  };
  recipes.forEach(visit);
  return [...ordered];
}

/**
 * Skriver et ferdig forberedt (og eventuelt smalnet) korpus i FK-trygg rekkefølge (kilde-records →
 * snapshots → ingrediens-utkast → oppskrifter, underoppskrifter først). Delt av `seedPublishedCorpus` (hele køen) og
 * `projectPublishedRecipe` (én oppskrift), så skriverekkefølgen finnes kun ett sted. Avstemmer/sletter
 * ingenting – kalleren avgjør om (og hvordan) DB skal avstemmes mot allowlisten.
 */
async function persistPreparedCorpus(
  repositories: PublishedCorpusSeedRepositories,
  prepared: PreparedPublishedCorpusSeed,
): Promise<SeedPhaseResult<PublishedCorpusEntityKind>[]> {
  return [
    await persistPhase("sourceRecord", prepared.sourceRecords, repositories.sourceRecords, true),
    await persistPhase(
      "sourceSnapshot",
      prepared.sourceSnapshots,
      repositories.sourceSnapshots,
      true,
    ),
    await persistPhase(
      "ingredientDraft",
      prepared.ingredientDrafts,
      repositories.ingredients,
      true,
    ),
    await persistPhase("recipe", subRecipesFirst(prepared.recipes), repositories.recipes, true),
  ];
}

// --- Projeksjon av ÉN publisert oppskrift (delt med admin «gjør synlig»-handlingen, ADR 0172) ---

/**
 * Utfallet av å slå opp én oppskrift for projisering. Skiller de menneskelig ulike situasjonene fra
 * hverandre, slik at admin-flaten kan forklare hvorfor en oppskrift IKKE kan gjøres synlig ennå.
 */
export type ProjectPublishedRecipeStatus = CatalogReadiness["status"];

export interface PrepareSinglePublishedRecipeResult {
  status: ProjectPublishedRecipeStatus;
  /** Det smalnede korpuset (kun ved `ready`): oppskriften + akkurat det den refererer. */
  projection?: PreparedPublishedCorpusSeed;
}

/**
 * Bygger og smalner det publiserte korpuset til ÉN oppskrift (nøkkel: den opprinnelige fixture-id-en)
 * UTEN å skrive noe. Ren funksjon. Tar med akkurat det oppskriften refererer – dens kilde-record/
 * snapshot og de pipeline-ingrediens-utkastene linjene peker på (Matvaretabellen-linjene FK-grunnlegges
 * separat av `projectPublishedRecipe`). Krever at oppskriften og alle underoppskriftene i den er klare for
 * katalogen (`catalogReadiness`) – ellers ville en senere avstemmende full seed (ADR 0157) slettet dem igjen.
 */
export function prepareSinglePublishedRecipeProjection(
  raw: RawPipelineCorpus,
  recipeId: string,
  options: PreparePublishedCorpusOptions = {},
): PrepareSinglePublishedRecipeResult {
  const mapId = options.mapId ?? identityIdMapper;

  const readiness = catalogReadiness(recipeId, catalogGate(raw, options.allowlist));
  if (readiness.status !== "ready") return { status: readiness.status };

  // Underoppskriftene må med: `recipe_ingredients.sub_recipe_id` er en hard FK til `recipes` (ADR 0120).
  // `externalId` bærer den opprinnelige fixture-id-en (ADR 0144).
  const prepared = preparePublishedCorpusSeed(raw, { mapId, allowlist: options.allowlist });
  const included = new Set(readiness.recipeIds);
  const recipes = prepared.recipes.filter(
    ({ externalId }) => externalId !== undefined && included.has(externalId),
  );

  const ingredientIds = new Set(
    recipes.flatMap((r) => r.ingredients.map((line) => line.ingredientId)),
  );
  const ingredientDrafts = prepared.ingredientDrafts.filter((draft) => ingredientIds.has(draft.id));
  const recipeSnapshotIds = new Set(recipes.map((r) => r.source.id));
  const sourceSnapshots = prepared.sourceSnapshots.filter((snapshot) =>
    recipeSnapshotIds.has(snapshot.id),
  );
  const snapshotRecordIds = new Set(
    sourceSnapshots
      .map((snapshot) => snapshot.sourceRecordId)
      .filter((id): id is string => id !== undefined),
  );
  const sourceRecords = prepared.sourceRecords.filter((record) => snapshotRecordIds.has(record.id));

  return {
    status: "ready",
    projection: { sourceRecords, sourceSnapshots, ingredientDrafts, recipes },
  };
}

export interface ProjectPublishedRecipeOptions extends PreparePublishedCorpusOptions {
  /** Fixture-id-en til oppskriften som skal projiseres (f.eks. `recipe-gresk-salat`). */
  recipeId: string;
  /** Rådata fra pipeline-køen (injiserbar; default: les fra disk via `loadPipelineCorpus`). */
  raw?: RawPipelineCorpus;
}

/**
 * Regner ut hvilke Matvaretabellen-ingredienser ÉN projisert oppskrift trenger FK-grunnlagt (i
 * lagrings-/remappet form), slik at vi kan grunnlegge KUN dem i stedet for hele korpuset (ytelse, ADR
 * 0172). Settet er:
 *  1. Ingrediensene oppskriftslinjene peker direkte på og som IKKE er pipeline-utkast (dvs. korpus-
 *     ingredienser – FK-mål for `recipe_ingredients.ingredient_id`).
 *  2. Utlånerne (ADR 0130) for de projiserte utkastene som låner næring/tetthet fra korpuset – så
 *     «lånt fra X»-lenken på ingredienssiden alltid peker på en ingrediens som finnes.
 *
 * Utlåner-oppslaget bruker kode-registeret `INGREDIENT_DATA_BORROWS` (fixture-id-er), remappet med
 * samme `mapId`. Utkastenes fixture-id-er hentes fra rå-køen (de projiserte utkastene bærer kun
 * remappede id-er). Selve den lånte NÆRINGEN beregnes i kode fra korpuset og krever ikke DB-grunnlag –
 * dette er kun for sporbarhets-lenken.
 */
function collectMatvaretabellenGroundingIds(
  prepared: PreparedPublishedCorpusSeed,
  raw: RawPipelineCorpus,
  mapId: IdMapper,
): Set<string> {
  const draftIds = new Set(prepared.ingredientDrafts.map((draft) => draft.id));
  const retain = new Set<string>();
  for (const recipe of prepared.recipes) {
    for (const line of recipe.ingredients) {
      if (!draftIds.has(line.ingredientId)) retain.add(line.ingredientId);
    }
  }

  // Kart fra utkastets remappede id til dets fixture-id (utkastene i projeksjonen bærer ikke fixture-id).
  const draftFixtureByRemappedId = new Map<string, string>();
  for (const rawDraft of raw.ingredientDrafts) {
    const parsed = Ingredient.safeParse(rawDraft);
    if (parsed.success) draftFixtureByRemappedId.set(mapId(parsed.data.id), parsed.data.id);
  }
  const borrowsByBorrower = new Map(
    INGREDIENT_DATA_BORROWS.map((borrow) => [borrow.ingredientId, borrow]),
  );
  for (const draft of prepared.ingredientDrafts) {
    const fixtureId = draftFixtureByRemappedId.get(draft.id);
    if (fixtureId === undefined) continue;
    const borrow = borrowsByBorrower.get(fixtureId);
    if (borrow === undefined) continue;
    if (borrow.nutritionFromId !== undefined) retain.add(mapId(borrow.nutritionFromId));
    if (borrow.densityFromId !== undefined) retain.add(mapId(borrow.densityFromId));
  }
  return retain;
}

export interface ProjectPublishedRecipeResult {
  status: ProjectPublishedRecipeStatus;
  /** Det projiserte korpuset (kun ved `ready`). */
  projection?: PreparedPublishedCorpusSeed;
  /** Resultatet av den forutgående Matvaretabellen-importen (FK-grunnlag for `ing-mvt-*`-linjene). */
  matvaretabellen?: SeedMatvaretabellenResult;
  /** Skrivefasene (tom hvis ikke `ready`, eller ved invariantfeil). */
  phases: SeedPhaseResult<PublishedCorpusEntityKind>[];
  /** Invariant-/importfeil (tom = alt OK). Ved feil skrives ingen oppskrift/utkast. */
  errors: string[];
  /** True bare hvis oppskriften faktisk ble skrevet. */
  wrote: boolean;
}

/**
 * Projiserer ÉN publisert oppskrift til den live katalogen (Supabase) UMIDDELBART, ved å GJENBRUKE
 * seed-logikken (samme forberedelse, samme Matvaretabellen-FK-grunnlag, samme FK-trygge skriverekke-
 * følge og de samme invariantsjekkene som `seedPublishedCorpus`). Til forskjell fra full-seeden
 * avstemmer/sletter den INGENTING – den upserter kun denne ene oppskriften + akkurat det den refererer,
 * så andre live oppskrifter er urørt. Idempotent (upsert). Skriver ingenting hvis oppskriften ikke er
 * `ready` (se `ProjectPublishedRecipeStatus`) eller ved invariantfeil.
 */
export async function projectPublishedRecipe(
  repositories: PublishedCorpusSeedRepositories,
  options: ProjectPublishedRecipeOptions,
): Promise<ProjectPublishedRecipeResult> {
  const mapId = options.mapId ?? identityIdMapper;
  const raw = options.raw ?? loadPipelineCorpus();
  const preparedResult = prepareSinglePublishedRecipeProjection(raw, options.recipeId, {
    mapId,
    allowlist: options.allowlist,
  });
  if (preparedResult.status !== "ready" || !preparedResult.projection) {
    return { status: preparedResult.status, phases: [], errors: [], wrote: false };
  }
  const prepared = preparedResult.projection;

  // FK-grunnlag: Matvaretabellen-korpuset (idempotent), samme som full-seeden – men SMALNET til KUN
  // ingrediensene DENNE oppskriften trenger (+ utlånere), og bare de som IKKE alt finnes i databasen.
  // Full-seeden grunnlegger hele korpuset (~1500 rader), og hver ingrediens drar med seg bevis +
  // attributt-provenans som Supabase-repoene validerer med ekstra rundturer – å reskrive alt på HVERT
  // «gjør synlig»-klikk overskrider serverless-timeouten. Korpuset er stabilt referansedata som normalt
  // alt ligger i dev-databasen (seedet av full-seed-workflowen), så vi sjekker hvilke av de refererte
  // ingrediensene som mangler og grunnlegger KUN dem (ADR 0172). Den delte invariantsjekken validerer
  // mot ingrediensene som faktisk finnes ETTER grunnlegging (eksisterende ∪ nyskrevne), så en linje som
  // peker på en ingrediens som verken finnes eller lot seg grunnlegge, fortsatt fanges.
  const retainIngredientIds = collectMatvaretabellenGroundingIds(prepared, raw, mapId);
  const existingIngredientIds = new Set<string>();
  for (const id of retainIngredientIds) {
    if ((await repositories.ingredients.findById(id)) !== null) existingIngredientIds.add(id);
  }
  const missingIngredientIds = new Set(
    [...retainIngredientIds].filter((id) => !existingIngredientIds.has(id)),
  );
  const matvaretabellen = await seedMatvaretabellenTestImport(repositories, {
    mapId,
    retainIngredientIds: missingIngredientIds,
  });
  // Ingredienser som faktisk finnes etter grunnlegging: de som alt var der + de vi nettopp skrev.
  const matvaretabellenIngredientIds = new Set([
    ...existingIngredientIds,
    ...matvaretabellen.prepared.importData.ingredients.map((ingredient) => ingredient.id),
  ]);
  const errors = [
    ...matvaretabellen.persist.errors,
    ...collectInvariantErrors(prepared, matvaretabellenIngredientIds),
  ];
  if (errors.length > 0) {
    return {
      status: "ready",
      projection: prepared,
      matvaretabellen,
      phases: [],
      errors,
      wrote: false,
    };
  }

  const phases = await persistPreparedCorpus(repositories, prepared);
  return {
    status: "ready",
    projection: prepared,
    matvaretabellen,
    phases,
    errors: [],
    wrote: true,
  };
}

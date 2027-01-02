import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  Recipe,
  SourceMetadata,
  SourceRecord,
  isUuid,
} from "@etisk-mat/domain";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import { createFixtureIdToUuidMapper } from "./idMapping";
import {
  defaultPipelineDir,
  loadLiveCatalogAllowlist,
  loadPipelineCorpus,
  preparePublishedCorpusSeed,
  prepareSinglePublishedRecipeProjection,
  seedPublishedCorpus,
  type PublishedCorpusSeedRepositories,
  type RawPipelineCorpus,
} from "./publishedCorpusSeed";

const EXPECTED_MVT_INGREDIENTS = matvaretabellenImport.ingredients.length;
// Én kilde per matvare, og én for vitamin A i RE, som er hentet for seg (#846).
const EXPECTED_MVT_SNAPSHOTS = matvaretabellenTestSnapshot.rows.length + 1;

function makeRepos(): PublishedCorpusSeedRepositories {
  return {
    ingredients: new InMemoryRepository(Ingredient, { name: "Ingredient" }),
    evidence: new InMemoryRepository(EvidenceItem, { name: "EvidenceItem" }),
    attributeProvenance: new InMemoryRepository(AttributeProvenance, {
      name: "AttributeProvenance",
    }),
    sourceRecords: new InMemoryRepository(SourceRecord, { name: "SourceRecord" }),
    provenanceRuns: new InMemoryRepository(ProvenanceRun, { name: "ProvenanceRun" }),
    sourceSnapshots: new InMemoryRepository(SourceMetadata, { name: "SourceSnapshot" }),
    recipes: new InMemoryRepository(Recipe, { name: "Recipe" }),
  };
}

describe("loadPipelineCorpus (disk)", () => {
  it("leser de publiserte oppskriftene + ingrediens-utkastene fra pipeline-køen", () => {
    const raw = loadPipelineCorpus();
    // Kontraktstest mot den faktiske køen: minst noen oppskrifter + utkast finnes.
    expect(raw.recipes.length).toBeGreaterThan(0);
    expect(raw.ingredientDrafts.length).toBeGreaterThan(0);
    // Oppskriftene er pakket UT av `{ recipe, … }`-konvolutten (har et `title`-felt direkte).
    for (const recipe of raw.recipes) {
      expect(recipe).toBeTypeOf("object");
      expect(recipe).toHaveProperty("title");
    }
  });

  it("regner en ny ingrediens i en tilpasning som brukt, også når den står uendret fra kilden (#1163)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "korpus-"));
    try {
      mkdirSync(path.join(dir, "adaptations"));
      const adaptation = {
        sourceUrl: "https://example.org/suppe",
        changes: [
          {
            sourceLines: ["1 cup stock"],
            lines: [{ ingredientId: "ing-kraft", name: "kraft", quantity: 2, unit: "ss" }],
            reason: "Kraften finnes i norske butikker.",
          },
        ],
        newIngredients: [{ id: "ing-rodbete", name: "rødbete", category: "grønnsak" }],
      };
      writeFileSync(path.join(dir, "adaptations", "suppe.json"), JSON.stringify(adaptation));
      expect(loadPipelineCorpus(dir).adaptedIngredientIds).toEqual(
        new Set(["ing-kraft", "ing-rodbete"]),
      );
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("hele den faktiske køen seeder uten invariantfeil (FK-dekning)", async () => {
    const repos = makeRepos();
    const result = await seedPublishedCorpus(repos, { mapId: createFixtureIdToUuidMapper() });
    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    expect(result.prepared.recipes.length).toBeGreaterThan(0);
  });
});

describe("loadLiveCatalogAllowlist (ADR 0157)", () => {
  it("leser den versjonerte allowlist-fila (recipeIds → Set)", () => {
    const allowlist = loadLiveCatalogAllowlist(defaultPipelineDir());
    // Kontraktstest: fila finnes og gir et Set (kan være tomt når katalogen er tom).
    expect(allowlist).toBeInstanceOf(Set);
  });

  it("mangler fila → tomt sett (fail-closed, ingen projisering)", () => {
    const allowlist = loadLiveCatalogAllowlist("/finnes/ikke/pipeline");
    expect(allowlist.size).toBe(0);
  });
});

// --- Rene enhetstester med syntetiske rådata (ingen disk) ---

const SNAPSHOT_FIXTURE = {
  id: "src-snapshot-demo",
  sourceRecordId: "src-etisk-mat-egne-oppskrifter",
  sourceType: "other",
  title: "Demo-oppskrift",
  url: "https://www.etiskmat.no/egne-oppskrifter/demo",
  publisher: "Etisk Mat",
  retrievedAt: "2026-06-20T00:00:00.000Z",
  retrievalMethod: "manual",
  reliabilityTier: "high",
  license: "Eget originalinnhold.",
};

function publishedRecipeFixture(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: "recipe-demo",
    title: "Demo-rett",
    slug: "demo-rett",
    description: "En demo-rett for testing.",
    servings: 2,
    categories: { meals: [], servingRoles: ["hovedrett"], dishTypes: [] },
    ingredients: [
      { ingredientId: "ing-mvt-gulrot", displayQuantity: 1, displayUnit: "stk", optional: false },
      { ingredientId: "ing-demo-utkast", displayQuantity: 1, displayUnit: "stk", optional: false },
    ],
    steps: ["Bland alt."],
    source: SNAPSHOT_FIXTURE,
    scores: [],
    tags: [],
    status: "published",
    isExampleData: false,
    createdAt: "2026-06-20T00:00:00.000Z",
    updatedAt: "2026-06-20T00:00:00.000Z",
    ...overrides,
  };
}

const DRAFT_FIXTURE = {
  id: "ing-demo-utkast",
  canonicalName: "Demo-utkast",
  slug: "demo-utkast",
  category: "frukt",
  description: "Et ingrediens-utkast for testing.",
  evidenceIds: [],
  status: "draft",
  isExampleData: false,
  createdAt: "2026-06-20T00:00:00.000Z",
  updatedAt: "2026-06-20T00:00:00.000Z",
};

function rawCorpus(): RawPipelineCorpus {
  return { recipes: [publishedRecipeFixture()], ingredientDrafts: [DRAFT_FIXTURE] };
}

describe("preparePublishedCorpusSeed", () => {
  it("tar kun med publiserte oppskrifter (dropper needs_review/draft)", () => {
    const raw: RawPipelineCorpus = {
      recipes: [
        publishedRecipeFixture(),
        publishedRecipeFixture({ id: "recipe-draft", slug: "draft", status: "needs_review" }),
      ],
      ingredientDrafts: [DRAFT_FIXTURE],
    };
    const prepared = preparePublishedCorpusSeed(raw);
    expect(prepared.recipes.map((recipe) => recipe.id)).toEqual(["recipe-demo"]);
  });

  it("tar ikke med en oppskrift der antallet porsjoner er et anslag (#674)", () => {
    const raw: RawPipelineCorpus = {
      recipes: [publishedRecipeFixture({ servingsNotInSource: true })],
      ingredientDrafts: [DRAFT_FIXTURE],
    };
    expect(preparePublishedCorpusSeed(raw).recipes).toEqual([]);
    expect(prepareSinglePublishedRecipeProjection(raw, "recipe-demo").status).toBe("not_published");
  });

  it("ADR 0157: allowlist begrenser til godkjente oppskrifter", () => {
    const raw: RawPipelineCorpus = {
      recipes: [
        publishedRecipeFixture(),
        publishedRecipeFixture({ id: "recipe-annen", slug: "annen" }),
      ],
      ingredientDrafts: [DRAFT_FIXTURE],
    };
    const onlyDemo = preparePublishedCorpusSeed(raw, { allowlist: new Set(["recipe-demo"]) });
    expect(onlyDemo.recipes.map((recipe) => recipe.id)).toEqual(["recipe-demo"]);

    const none = preparePublishedCorpusSeed(raw, { allowlist: new Set<string>() });
    expect(none.recipes).toEqual([]);

    // Uten allowlist (undefined): ingen filtrering – begge tas med.
    const all = preparePublishedCorpusSeed(raw);
    expect(all.recipes.map((recipe) => recipe.id).sort()).toEqual(["recipe-annen", "recipe-demo"]);
  });

  it("dropper innebakte skår (re-beregnes deterministisk)", () => {
    // Bruk en EKTE publisert oppskrift fra køen (de bærer skår i fila); prepare skal nulle dem.
    const raw = loadPipelineCorpus();
    const withScores = (raw.recipes as { scores?: unknown[] }[]).find(
      (recipe) => Array.isArray(recipe.scores) && recipe.scores.length > 0,
    );
    expect(withScores).toBeDefined();
    const prepared = preparePublishedCorpusSeed({ recipes: [withScores], ingredientDrafts: [] });
    expect(prepared.recipes).toHaveLength(1);
    expect(prepared.recipes[0]!.scores).toEqual([]);
  });

  it("uuid-mapping remapper alle id-er og referanser konsistent", () => {
    const mapId = createFixtureIdToUuidMapper();
    const prepared = preparePublishedCorpusSeed(rawCorpus(), { mapId });

    const snapshotIds = new Set(prepared.sourceSnapshots.map((snapshot) => snapshot.id));
    const recordIds = new Set(prepared.sourceRecords.map((record) => record.id));
    const draftIds = new Set(prepared.ingredientDrafts.map((ingredient) => ingredient.id));

    for (const snapshot of prepared.sourceSnapshots) {
      expect(isUuid(snapshot.id)).toBe(true);
      if (snapshot.sourceRecordId !== undefined) {
        expect(recordIds.has(snapshot.sourceRecordId)).toBe(true);
      }
    }
    for (const draft of prepared.ingredientDrafts) expect(isUuid(draft.id)).toBe(true);

    expect(draftIds.has(mapId("ing-demo-utkast"))).toBe(true);
    for (const recipe of prepared.recipes) {
      expect(isUuid(recipe.id)).toBe(true);
      // ADR 0144: den opprinnelige fixture-id-en bevares som externalId, mens id remappes til UUID.
      expect(recipe.externalId).toBe("recipe-demo");
      expect(mapId(recipe.externalId!)).toBe(recipe.id);
      expect(snapshotIds.has(recipe.source.id)).toBe(true);
      const mvtLine = recipe.ingredients[0]!;
      expect(mvtLine.ingredientId).toBe(mapId("ing-mvt-gulrot"));
      const draftLine = recipe.ingredients[1]!;
      expect(draftIds.has(draftLine.ingredientId)).toBe(true);
    }
  });

  it("løser kilde-record fra kilderegisteret (remappet)", () => {
    const mapId = createFixtureIdToUuidMapper();
    const prepared = preparePublishedCorpusSeed(rawCorpus(), { mapId });
    expect(prepared.sourceRecords).toHaveLength(1);
    expect(prepared.sourceRecords[0]!.id).toBe(mapId("src-etisk-mat-egne-oppskrifter"));
  });
});

describe("seedPublishedCorpus (in-memory)", () => {
  it("seeder Matvaretabellen-grunnlaget + kilde-records/snapshots, utkast og oppskrifter", async () => {
    const repos = makeRepos();
    const result = await seedPublishedCorpus(repos, {
      raw: rawCorpus(),
      mapId: createFixtureIdToUuidMapper(),
    });

    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    expect(result.matvaretabellen?.persist.wrote).toBe(true);

    // Matvaretabellen-korpus + ett utkast, side om side.
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_MVT_INGREDIENTS + 1);
    // Matvaretabellen-snapshots + ett oppskrift-snapshot.
    expect(await repos.sourceSnapshots.list()).toHaveLength(EXPECTED_MVT_SNAPSHOTS + 1);
    expect(await repos.recipes.list()).toHaveLength(1);

    // FK-invariant: hver oppskriftslinje peker på en ingrediens som faktisk er seedet.
    const seededIngredientIds = new Set((await repos.ingredients.list()).map((i) => i.id));
    for (const recipe of await repos.recipes.list()) {
      expect(recipe.status).toBe("published");
      expect(recipe.isExampleData).toBe(false);
      for (const line of recipe.ingredients) {
        expect(seededIngredientIds.has(line.ingredientId)).toBe(true);
      }
    }
    for (const phase of result.phases) {
      expect(phase.created).toBe(phase.total);
      expect(phase.updated).toBe(0);
    }
  });

  it("er idempotent: ny seeding oppdaterer i stedet for å duplisere", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    await seedPublishedCorpus(repos, { raw: rawCorpus(), mapId });
    const second = await seedPublishedCorpus(repos, { raw: rawCorpus(), mapId });

    expect(second.errors).toEqual([]);
    for (const phase of second.phases) {
      expect(phase.created).toBe(0);
      expect(phase.updated).toBe(phase.total);
    }
    expect(await repos.recipes.list()).toHaveLength(1);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_MVT_INGREDIENTS + 1);
  });

  it("ADR 0157: avstemmer – sletter DB-oppskrifter som ikke er på allowlisten", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    // En «spøkelses»-oppskrift ligger alt i databasen (fra en tidligere seed).
    await repos.recipes.upsert(
      publishedRecipeFixture({
        id: mapId("recipe-ghost"),
        slug: "ghost",
        externalId: "recipe-ghost",
      }),
    );

    const result = await seedPublishedCorpus(repos, {
      raw: rawCorpus(),
      mapId,
      allowlist: new Set(["recipe-demo"]),
    });

    expect(result.wrote).toBe(true);
    expect(result.recipesRemoved).toBe(1);
    const remaining = (await repos.recipes.list()).map((recipe) => recipe.externalId);
    expect(remaining).toEqual(["recipe-demo"]); // spøkelset er borte, kun godkjent oppskrift igjen
  });

  it.each([
    ["holdt tilbake", {}, ["recipe-demo"]],
    ["holdt tilbake med en ny underoppskrift", { subRecipeId: "recipe-ny" }, ["recipe-demo"]],
    ["klar, men venter på en underoppskrift", { subRecipeId: "recipe-ny" }, []],
  ])("lar den godkjente versjonen stå når den nye er %s (#775)", async (_, line, held) => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    const allowlist = new Set(["recipe-demo"]);
    await seedPublishedCorpus(repos, { raw: rawCorpus(), mapId, allowlist });
    const approved = await repos.recipes.list();
    expect(approved).toHaveLength(1);
    const next = Recipe.parse(publishedRecipeFixture({ title: "Ny versjon" }));
    const raw: RawPipelineCorpus = {
      ...rawCorpus(),
      recipes: [{ ...next, ingredients: next.ingredients.map((item) => ({ ...item, ...line })) }],
      heldRecipeIds: new Set(held),
    };

    const result = await seedPublishedCorpus(repos, { raw, mapId, allowlist });

    expect(result).toMatchObject({ wrote: true, recipesRemoved: 0 });
    expect(await repos.recipes.list()).toEqual(approved);
  });

  it("beholder raden til en oppskrift som er tatt ut av bruk (ADR 20270102-vftf)", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    await seedPublishedCorpus(repos, {
      raw: rawCorpus(),
      mapId,
      allowlist: new Set(["recipe-demo"]),
    });
    const raw = { ...rawCorpus(), withdrawnRecipeIds: new Set(["recipe-demo"]) };
    const result = await seedPublishedCorpus(repos, { raw, mapId, allowlist: new Set() });
    expect(result.recipesRemoved).toBe(0);
    expect(await repos.recipes.list()).toHaveLength(1);
  });

  it("ADR 0157: uten allowlist rører seeden ikke eksisterende rader (additiv)", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    await repos.recipes.upsert(
      publishedRecipeFixture({
        id: mapId("recipe-ghost"),
        slug: "ghost",
        externalId: "recipe-ghost",
      }),
    );

    const result = await seedPublishedCorpus(repos, { raw: rawCorpus(), mapId });

    expect(result.recipesRemoved).toBe(0);
    const remaining = (await repos.recipes.list()).map((recipe) => recipe.externalId).sort();
    expect(remaining).toEqual(["recipe-demo", "recipe-ghost"]); // begge beholdt
  });

  it("rapporterer dangling FK som invariantfeil og skriver ingen oppskrifter", async () => {
    const repos = makeRepos();
    const raw: RawPipelineCorpus = {
      recipes: [
        publishedRecipeFixture({
          ingredients: [
            {
              ingredientId: "ing-finnes-ikke",
              displayQuantity: 1,
              displayUnit: "stk",
              optional: false,
            },
          ],
        }),
      ],
      ingredientDrafts: [],
    };
    const mapId = createFixtureIdToUuidMapper();
    const result = await seedPublishedCorpus(repos, { raw, mapId });
    expect(result.wrote).toBe(false);
    // Feilmeldingen refererer den remappede (lagrings-)id-en.
    expect(result.errors.some((error) => error.includes(mapId("ing-finnes-ikke")))).toBe(true);
    expect(await repos.recipes.list()).toHaveLength(0);
  });
});

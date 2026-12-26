import { describe, expect, it, vi } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  Recipe,
  SourceMetadata,
  SourceRecord,
} from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import { createFixtureIdToUuidMapper } from "./idMapping";
import {
  prepareSinglePublishedRecipeProjection,
  projectPublishedRecipe,
  type PublishedCorpusSeedRepositories,
  type RawPipelineCorpus,
} from "./publishedCorpusSeed";

const CORPUS_INGREDIENT_COUNT = matvaretabellenImport.ingredients.length;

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

const OTHER_DRAFT_FIXTURE = {
  ...DRAFT_FIXTURE,
  id: "ing-annen-utkast",
  canonicalName: "Annet utkast",
  slug: "annet-utkast",
};

/** To publiserte oppskrifter + to utkast (kun det ene brukes av demo-retten). */
function rawCorpus(): RawPipelineCorpus {
  return {
    recipes: [
      publishedRecipeFixture(),
      publishedRecipeFixture({
        id: "recipe-annen",
        slug: "annen-rett",
        ingredients: [
          {
            ingredientId: "ing-mvt-gulrot",
            displayQuantity: 2,
            displayUnit: "stk",
            optional: false,
          },
        ],
      }),
    ],
    ingredientDrafts: [DRAFT_FIXTURE, OTHER_DRAFT_FIXTURE],
  };
}

/** En foreldrerett som refererer en publisert underoppskrift via `subRecipeId` (ADR 0120/0121). */
function rawCorpusWithSubRecipe(): RawPipelineCorpus {
  return {
    recipes: [
      publishedRecipeFixture({
        id: "recipe-parent",
        slug: "parent-rett",
        ingredients: [
          {
            ingredientId: "ing-mvt-gulrot",
            displayQuantity: 1,
            displayUnit: "stk",
            optional: false,
          },
          {
            ingredientId: "ing-demo-utkast",
            subRecipeId: "recipe-sub",
            displayQuantity: 1,
            displayUnit: "stk",
            optional: false,
          },
        ],
      }),
      publishedRecipeFixture({
        id: "recipe-sub",
        slug: "sub-rett",
        ingredients: [
          {
            ingredientId: "ing-mvt-gulrot",
            displayQuantity: 3,
            displayUnit: "stk",
            optional: false,
          },
        ],
      }),
    ],
    ingredientDrafts: [DRAFT_FIXTURE],
  };
}

describe("prepareSinglePublishedRecipeProjection", () => {
  it("tar med refererte underoppskrifter transitivt (FK sub_recipe_id)", () => {
    const result = prepareSinglePublishedRecipeProjection(
      rawCorpusWithSubRecipe(),
      "recipe-parent",
      {
        mapId: createFixtureIdToUuidMapper(),
        allowlist: new Set(["recipe-parent", "recipe-sub"]),
      },
    );
    expect(result.status).toBe("ready");
    expect(result.projection!.recipes.map((r) => r.externalId).sort()).toEqual([
      "recipe-parent",
      "recipe-sub",
    ]);
  });

  it.each([
    ["ikke står på allowlisten", ["recipe-parent"], []],
    ["er holdt tilbake i siste kjøring", ["recipe-parent", "recipe-sub"], ["recipe-sub"]],
  ])("venter når underoppskriften %s (#775)", (_, allowed, held) => {
    const raw = { ...rawCorpusWithSubRecipe(), heldRecipeIds: new Set(held) };
    const allowlist = new Set(allowed);
    expect(prepareSinglePublishedRecipeProjection(raw, "recipe-parent", { allowlist })).toEqual({
      status: "waiting_for_sub_recipe",
    });
  });

  it("not_found når oppskriften ikke finnes i køen", () => {
    const result = prepareSinglePublishedRecipeProjection(rawCorpus(), "recipe-finnes-ikke");
    expect(result.status).toBe("not_found");
    expect(result.projection).toBeUndefined();
  });

  it("not_published når oppskriften finnes, men ikke er published", () => {
    const raw: RawPipelineCorpus = {
      recipes: [publishedRecipeFixture({ status: "needs_review" })],
      ingredientDrafts: [DRAFT_FIXTURE],
    };
    expect(prepareSinglePublishedRecipeProjection(raw, "recipe-demo").status).toBe("not_published");
  });

  it("not_allowlisted når oppskriften ikke står på den gitte allowlisten", () => {
    const result = prepareSinglePublishedRecipeProjection(rawCorpus(), "recipe-demo", {
      allowlist: new Set(["recipe-annen"]),
    });
    expect(result.status).toBe("not_allowlisted");
  });

  it("ready + smalner til KUN den ene oppskriften og det den refererer", () => {
    const mapId = createFixtureIdToUuidMapper();
    const result = prepareSinglePublishedRecipeProjection(rawCorpus(), "recipe-demo", {
      mapId,
      allowlist: new Set(["recipe-demo"]),
    });
    expect(result.status).toBe("ready");
    const projection = result.projection!;
    expect(projection.recipes.map((recipe) => recipe.externalId)).toEqual(["recipe-demo"]);
    // Kun utkastet demo-retten faktisk bruker – ikke det andre utkastet.
    expect(projection.ingredientDrafts.map((draft) => draft.id)).toEqual([
      mapId("ing-demo-utkast"),
    ]);
    // Kilde-record/snapshot for nettopp denne oppskriften.
    expect(projection.sourceSnapshots.map((snapshot) => snapshot.id)).toEqual([
      mapId("src-snapshot-demo"),
    ]);
    expect(projection.sourceRecords.map((record) => record.id)).toEqual([
      mapId("src-etisk-mat-egne-oppskrifter"),
    ]);
  });
});

describe("projectPublishedRecipe (in-memory)", () => {
  it("skriver ÉN oppskrift + dens utkast + Matvaretabellen-grunnlaget, uten å røre andre", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    const result = await projectPublishedRecipe(repos, {
      raw: rawCorpus(),
      recipeId: "recipe-demo",
      mapId,
      allowlist: new Set(["recipe-demo", "recipe-annen"]),
    });

    expect(result.status).toBe("ready");
    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);

    // Kun demo-retten er skrevet (ikke recipe-annen), selv om begge er allowlistet.
    const recipes = await repos.recipes.list();
    expect(recipes.map((recipe) => recipe.externalId)).toEqual(["recipe-demo"]);
    // Ytelse (ADR 0172): KUN den refererte Matvaretabellen-ingrediensen grunnlegges (ikke hele
    // korpuset) + det ene refererte utkastet. Demo-retten peker på `ing-mvt-gulrot` + `ing-demo-utkast`.
    const ingredientIds = (await repos.ingredients.list())
      .map((ingredient) => ingredient.id)
      .sort();
    expect(ingredientIds).toEqual([mapId("ing-mvt-gulrot"), mapId("ing-demo-utkast")].sort());
    expect(ingredientIds).not.toContain(mapId("ing-annen-utkast"));
    // Ingen unødvendige korpus-ingredienser (langt færre enn hele korpuset).
    expect(ingredientIds.length).toBeLessThan(CORPUS_INGREDIENT_COUNT);
  });

  it("grunnlegger IKKE Matvaretabellen-ingredienser som alt finnes i databasen (ytelse, ADR 0172)", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    // Korpus-ingrediensen ligger alt i databasen (typisk: full-seed-workflowen har kjørt før).
    await repos.ingredients.upsert(
      Ingredient.parse({
        ...DRAFT_FIXTURE,
        id: mapId("ing-mvt-gulrot"),
        canonicalName: "Gulrot",
        slug: "gulrot",
        category: "grønnsak",
        status: "needs_review",
      }),
    );

    const result = await projectPublishedRecipe(repos, {
      raw: rawCorpus(),
      recipeId: "recipe-demo",
      mapId,
      allowlist: new Set(["recipe-demo"]),
    });

    expect(result.status).toBe("ready");
    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    // Gulrot fantes alt, så den (og dens bevis/attributt-provenans) skrives IKKE på nytt.
    expect(result.matvaretabellen!.prepared.importData.ingredients).toHaveLength(0);
    expect(result.matvaretabellen!.persist.evidenceCount).toBe(0);
    // Oppskriften er likevel skrevet (invarianten godtar den eksisterende ingrediensen).
    expect((await repos.recipes.list()).map((r) => r.externalId)).toEqual(["recipe-demo"]);
  });

  it("grunnlegger utlåner-ingrediensen for et projisert datalån-utkast (ADR 0130)", async () => {
    // `ing-rodlok` er et utkast som låner næring/tetthet fra `ing-mvt-lok` (INGREDIENT_DATA_BORROWS).
    // Ingen oppskriftslinje peker DIREKTE på utlåneren, men den må likevel grunnlegges så «lånt fra
    // løk»-lenken på ingredienssiden peker på en ingrediens som finnes.
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    const raw: RawPipelineCorpus = {
      recipes: [
        publishedRecipeFixture({
          ingredients: [
            { ingredientId: "ing-rodlok", displayQuantity: 1, displayUnit: "stk", optional: false },
          ],
        }),
      ],
      ingredientDrafts: [
        {
          ...DRAFT_FIXTURE,
          id: "ing-rodlok",
          canonicalName: "Rødløk",
          slug: "rodlok",
          category: "grønnsak",
        },
      ],
    };
    const result = await projectPublishedRecipe(repos, {
      raw,
      recipeId: "recipe-demo",
      mapId,
      allowlist: new Set(["recipe-demo"]),
    });
    expect(result.status).toBe("ready");
    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    const ingredientIds = (await repos.ingredients.list()).map((ingredient) => ingredient.id);
    expect(ingredientIds).toContain(mapId("ing-rodlok")); // utkastet selv
    expect(ingredientIds).toContain(mapId("ing-mvt-lok")); // utlåneren, grunnlagt for sporbarhet
  });

  it("er additiv/idempotent: rører ikke en annen live oppskrift, og re-kjøring oppdaterer", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    const allowlist = new Set(["recipe-demo", "recipe-annen"]);

    // En annen oppskrift ligger alt live (fra en tidligere projisering).
    await repos.recipes.upsert(
      Recipe.parse(
        publishedRecipeFixture({
          id: mapId("recipe-annen"),
          externalId: "recipe-annen",
          slug: "annen-rett",
          ingredients: [
            {
              ingredientId: mapId("ing-mvt-gulrot"),
              displayQuantity: 2,
              displayUnit: "stk",
              optional: false,
            },
          ],
        }),
      ),
    );

    await projectPublishedRecipe(repos, {
      raw: rawCorpus(),
      recipeId: "recipe-demo",
      mapId,
      allowlist,
    });
    const afterFirst = (await repos.recipes.list()).map((recipe) => recipe.externalId).sort();
    expect(afterFirst).toEqual(["recipe-annen", "recipe-demo"]); // den andre er urørt

    const second = await projectPublishedRecipe(repos, {
      raw: rawCorpus(),
      recipeId: "recipe-demo",
      mapId,
      allowlist,
    });
    expect(second.wrote).toBe(true);
    for (const phase of second.phases) {
      if (phase.entity === "recipe") expect(phase.updated).toBe(phase.total);
    }
    expect((await repos.recipes.list()).length).toBe(2); // ingen duplikater
  });

  it("skriver foreldrerett + referert underoppskrift sammen (FK sub_recipe_id)", async () => {
    const repos = makeRepos();
    // Fremmednøkkelen godtar ikke retten før underoppskriften er skrevet (#775).
    const upsert = vi.spyOn(repos.recipes, "upsert");
    const result = await projectPublishedRecipe(repos, {
      raw: rawCorpusWithSubRecipe(),
      recipeId: "recipe-parent",
      mapId: createFixtureIdToUuidMapper(),
      allowlist: new Set(["recipe-parent", "recipe-sub"]),
    });
    expect(result.status).toBe("ready");
    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    const written = upsert.mock.calls.map(([recipe]) => Recipe.parse(recipe).externalId);
    expect(written).toEqual(["recipe-sub", "recipe-parent"]);
  });

  it("skriver ingenting når underoppskriften ikke er klar (#775)", async () => {
    const repos = makeRepos();
    const result = await projectPublishedRecipe(repos, {
      raw: rawCorpusWithSubRecipe(),
      recipeId: "recipe-parent",
      allowlist: new Set(["recipe-parent"]),
    });
    expect(result).toMatchObject({ status: "waiting_for_sub_recipe", wrote: false });
    expect(await repos.recipes.list()).toEqual([]);
  });

  it("skriver ingenting når oppskriften ikke er allowlistet", async () => {
    const repos = makeRepos();
    const result = await projectPublishedRecipe(repos, {
      raw: rawCorpus(),
      recipeId: "recipe-demo",
      mapId: createFixtureIdToUuidMapper(),
      allowlist: new Set(["recipe-annen"]),
    });
    expect(result.status).toBe("not_allowlisted");
    expect(result.wrote).toBe(false);
    expect(await repos.recipes.list()).toHaveLength(0);
  });

  it("rapporterer dangling FK som invariantfeil og skriver ingen oppskrift", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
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
    const result = await projectPublishedRecipe(repos, {
      raw,
      recipeId: "recipe-demo",
      mapId,
      allowlist: new Set(["recipe-demo"]),
    });
    expect(result.wrote).toBe(false);
    expect(result.errors.some((error) => error.includes(mapId("ing-finnes-ikke")))).toBe(true);
    expect(await repos.recipes.list()).toHaveLength(0);
  });
});

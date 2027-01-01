import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  Recipe,
  SourceMetadata,
  SourceRecord,
} from "@etisk-mat/domain";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import type { DevSeedEnv } from "./devSeed";
import {
  formatPublishedCorpusDevSeedStepSummary,
  runPublishedCorpusDevSeed,
} from "./publishedCorpusDevSeed";
import type {
  LoadRecipeDataGaps,
  PublishedCorpusSeedRepositories,
  RawPipelineCorpus,
} from "./publishedCorpusSeed";

/** Et komplett, gyldig write-miljø (peker på et tydelig dev-prosjekt). */
const WRITE_ENV: DevSeedEnv = {
  ALLOW_DEV_SEED: "true",
  NODE_ENV: "development",
  SUPABASE_URL: "https://dev-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
};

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

const RECIPE_FIXTURE = {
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
};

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

function loadRaw(): RawPipelineCorpus {
  return { recipes: [RECIPE_FIXTURE], ingredientDrafts: [DRAFT_FIXTURE] };
}

// ADR 0157: live-katalog-allowlisten som godkjenner demo-oppskriften for projisering.
const loadAllowlist = (): ReadonlySet<string> => new Set(["recipe-demo"]);

/** Alle oppskriftene er målt og mangler ingenting. */
const noGaps: LoadRecipeDataGaps = async (ids) => new Map(ids.map((id) => [id, []]));

function makeInMemoryRepos(): PublishedCorpusSeedRepositories {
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

function throwingBuilder(): PublishedCorpusSeedRepositories {
  throw new Error("buildRepositories skal ikke kalles i dry-run/blocked");
}

const EXPECTED_TOTAL_INGREDIENTS = matvaretabellenImport.ingredients.length + 1;
// Én kilde per matvare, og én for vitamin A i RE, som er hentet for seg (#846).
const EXPECTED_TOTAL_SNAPSHOTS = matvaretabellenTestSnapshot.rows.length + 1 + 1;

describe("runPublishedCorpusDevSeed", () => {
  it("dry-run som standard: skriver ingenting, bygger ingen repos", async () => {
    const result = await runPublishedCorpusDevSeed({
      env: {},
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
      loadRaw,
      loadAllowlist,
      loadDataGaps: noGaps,
    });
    expect(result.mode).toBe("dry-run");
    expect(result.wrote).toBe(false);
    expect(result.plan.recipes).toBe(1);
    expect(result.plan.ingredientDrafts).toBe(1);
    expect(result.plan.sourceRecords).toBe(1);
    expect(result.plan.recipeIngredientLines).toBe(2);
  });

  it("blokkerer i production uten å bygge repos", async () => {
    const result = await runPublishedCorpusDevSeed({
      env: { ...WRITE_ENV, NODE_ENV: "production" },
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
      loadRaw,
      loadAllowlist,
      loadDataGaps: noGaps,
    });
    expect(result.mode).toBe("blocked");
    expect(result.wrote).toBe(false);
  });

  it("write-modus seeder korpuset via injiserte (in-memory) repos – publisert, ikke eksempeldata", async () => {
    const repos = makeInMemoryRepos();
    const result = await runPublishedCorpusDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
      loadRaw,
      loadAllowlist,
      loadDataGaps: noGaps,
    });

    expect(result.mode).toBe("write");
    expect(result.wrote).toBe(true);
    expect(result.seed?.errors).toEqual([]);

    expect(await repos.recipes.list()).toHaveLength(1);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_TOTAL_INGREDIENTS);
    expect(await repos.sourceSnapshots.list()).toHaveLength(EXPECTED_TOTAL_SNAPSHOTS);

    for (const recipe of await repos.recipes.list()) {
      expect(recipe.isExampleData).toBe(false);
      expect(recipe.status).toBe("published");
    }
  });

  it("ADR 0157: tom allowlist projiserer INGEN oppskrifter (spøkelser gjenoppstår ikke)", async () => {
    const repos = makeInMemoryRepos();
    const result = await runPublishedCorpusDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
      loadRaw,
      loadAllowlist: () => new Set<string>(),
      loadDataGaps: noGaps,
    });

    expect(result.mode).toBe("write");
    expect(result.plan.recipes).toBe(0);
    // Ingrediens-korpuset (FK-grunnlaget) skrives fortsatt; kun oppskriftene holdes ute.
    expect(await repos.recipes.list()).toHaveLength(0);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_TOTAL_INGREDIENTS);
  });

  it("ADR 0157: avstemmer mot en ikke-tom DB – sletter oppskrift som falt av allowlisten", async () => {
    const repos = makeInMemoryRepos();
    // En oppskrift ligger alt i DB fra en tidligere seed (standalone seed uten forutgående reset).
    await repos.recipes.upsert({ ...RECIPE_FIXTURE, id: "recipe-ghost", slug: "ghost" });

    const result = await runPublishedCorpusDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
      loadRaw: () => ({ recipes: [], ingredientDrafts: [DRAFT_FIXTURE] }),
      loadAllowlist: () => new Set<string>(), // tom allowlist → ingen oppskrifter skal være live
      loadDataGaps: noGaps,
    });

    expect(result.mode).toBe("write");
    expect(result.seed?.recipesRemoved).toBe(1);
    expect(await repos.recipes.list()).toHaveLength(0); // spøkelset er faktisk fjernet fra live
  });

  it("ADR 0157: allowlist som ikke matcher, holder oppskriften ute", async () => {
    const result = await runPublishedCorpusDevSeed({
      env: {},
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
      loadRaw,
      loadAllowlist: () => new Set(["en-annen-oppskrift"]),
      loadDataGaps: noGaps,
    });
    expect(result.plan.recipes).toBe(0);
  });

  it("gir den guardede env-en videre til repo-byggeren (ikke process.env)", async () => {
    const repos = makeInMemoryRepos();
    let receivedEnv: DevSeedEnv | undefined;
    await runPublishedCorpusDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: (env) => {
        receivedEnv = env;
        return repos;
      },
      loadRaw,
      loadAllowlist,
      loadDataGaps: noGaps,
    });
    expect(receivedEnv).toBe(WRITE_ENV);
  });
});

describe("oppskrifter med åpne datahull (#742, ADR 0190)", () => {
  /** En rett som bruker demo-retten, og en uavhengig rett. Alle tre står på allowlisten. */
  const SAUCED = {
    ...RECIPE_FIXTURE,
    id: "recipe-med-demo",
    title: "Rett med demo",
    slug: "rett-med-demo",
    ingredients: [{ ...RECIPE_FIXTURE.ingredients[0], subRecipeId: "recipe-demo" }],
  };
  const OTHER = { ...RECIPE_FIXTURE, id: "recipe-annen", title: "Annen rett", slug: "annen-rett" };
  const seed = (
    repos: PublishedCorpusSeedRepositories,
    loadDataGaps: LoadRecipeDataGaps,
    title = RECIPE_FIXTURE.title,
  ) =>
    runPublishedCorpusDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
      loadRaw: () => ({
        recipes: [{ ...RECIPE_FIXTURE, title }, SAUCED, OTHER],
        ingredientDrafts: [DRAFT_FIXTURE],
      }),
      loadAllowlist: () => new Set(["recipe-demo", "recipe-med-demo", "recipe-annen"]),
      loadDataGaps,
    });
  const demoLacksWelfare: LoadRecipeDataGaps = async (ids) =>
    new Map(ids.map((id) => [id, id === "recipe-demo" ? ["Dyrevelferd: Honning"] : []]));
  const titles = async (repos: PublishedCorpusSeedRepositories) =>
    (await repos.recipes.list()).map((recipe) => recipe.title).sort();

  it("blir ikke synlige, heller ikke retten som bruker dem, og grunnen står i oppsummeringen", async () => {
    const repos = makeInMemoryRepos();
    const result = await seed(repos, demoLacksWelfare);

    expect(result.wrote).toBe(true);
    expect(await titles(repos)).toEqual(["Annen rett"]);
    expect(result.plan.recipes).toBe(1);
    expect(result.skipped).toEqual([
      {
        recipeId: "recipe-demo",
        title: "Demo-rett",
        reason: "mangler data: Dyrevelferd: Honning",
      },
      { recipeId: "recipe-med-demo", title: "Rett med demo", reason: "venter på Demo-rett" },
    ]);
    const summary = formatPublishedCorpusDevSeedStepSummary(result);
    expect(summary).toContain("### Hoppet over (2)");
    expect(summary).toContain("- **Demo-rett:** mangler data: Dyrevelferd: Honning");
  });

  it("står urørt når de alt er synlige", async () => {
    const repos = makeInMemoryRepos();
    await seed(repos, noGaps);
    const visible = await titles(repos);
    expect(visible).toEqual(["Annen rett", "Demo-rett", "Rett med demo"]);

    const result = await seed(repos, demoLacksWelfare, "Ny versjon");

    expect(result.seed?.recipesRemoved).toBe(0);
    expect(await titles(repos)).toEqual(visible);
  });

  it("regnes ikke som klare når de ikke er målt", async () => {
    const repos = makeInMemoryRepos();
    const result = await seed(repos, async () => new Map());

    expect(await titles(repos)).toEqual([]);
    expect(result.skipped.map(({ reason }) => reason)).toEqual(
      Array(3).fill("datagrunnlaget kunne ikke måles"),
    );
  });
});

describe("formatPublishedCorpusDevSeedStepSummary", () => {
  it("dry-run: viser modus og plan-tellinger, men ingen fase-tabell", async () => {
    const result = await runPublishedCorpusDevSeed({
      env: {},
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
      loadRaw,
      loadAllowlist,
      loadDataGaps: noGaps,
    });
    const summary = formatPublishedCorpusDevSeedStepSummary(result);
    expect(summary).toContain("## Publisert korpus dev-seed");
    expect(summary).toContain("`dry-run`");
    expect(summary).toContain("| Recipe | 1 |");
    expect(summary).not.toContain("Resultat per fase");
  });

  it("write: inkluderer per-fase-tabell for begge deler", async () => {
    const repos = makeInMemoryRepos();
    const result = await runPublishedCorpusDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
      loadRaw,
      loadAllowlist,
      loadDataGaps: noGaps,
    });
    const summary = formatPublishedCorpusDevSeedStepSummary(result);
    expect(summary).toContain("`write`");
    expect(summary).toContain("### Resultat per fase");
    expect(summary).toContain("| Publisert korpus | recipe |");
    expect(summary).toContain("| Matvaretabellen | ingredient |");
  });
});

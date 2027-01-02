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
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import { createFixtureIdToUuidMapper } from "./idMapping";
import { loadPipelineCorpus } from "./publishedCorpusSeed";
import { syncPipelineIngredients } from "./syncPipelineIngredients";

const mapId = createFixtureIdToUuidMapper();
// To ingredienser holder: hele korpuset skrives på samme måte, bare tregere.
const corpus = matvaretabellenImport.ingredients.filter((ingredient) =>
  ["ing-mvt-gulrot", "ing-mvt-lok"].includes(ingredient.id),
);

function makeRepos() {
  return {
    ingredients: new InMemoryRepository(Ingredient, { name: "Ingredient" }),
    evidence: new InMemoryRepository(EvidenceItem, { name: "EvidenceItem" }),
    attributeProvenance: new InMemoryRepository(AttributeProvenance, {
      name: "AttributeProvenance",
    }),
    sourceRecords: new InMemoryRepository(SourceRecord, { name: "SourceRecord" }),
    provenanceRuns: new InMemoryRepository(ProvenanceRun, { name: "ProvenanceRun" }),
    sourceSnapshots: new InMemoryRepository(SourceMetadata, { name: "SourceSnapshot" }),
  };
}

const draft = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  canonicalName: id.replace("ing-", ""),
  slug: id.replace("ing-", ""),
  category: "annet",
  evidenceIds: [],
  status: "draft",
  isExampleData: false,
  createdAt: "2026-12-26T06:33:49.245Z",
  updatedAt: "2026-12-26T06:33:49.245Z",
  ...overrides,
});

/** Fil-kø der én oppskrift bruker korpuset over og de oppgitte utkastene. */
const queue = (drafts: { id: string }[], usedIds = drafts.map(({ id }) => id)) => ({
  ingredientDrafts: drafts,
  recipes: [
    {
      id: "recipe-test",
      title: "Test",
      slug: "test",
      servings: 2,
      ingredients: [...corpus.map(({ id }) => id), ...usedIds].map((ingredientId) => ({
        ingredientId,
        displayQuantity: 1,
        displayUnit: "stk",
      })),
      steps: ["Bland alt."],
      source: {
        id: "src-test",
        sourceType: "other",
        title: "Test",
        retrievedAt: "2026-12-26T06:30:00.000Z",
      },
      status: "draft",
      createdAt: "2026-12-26T06:30:00.000Z",
      updatedAt: "2026-12-26T06:30:00.000Z",
    },
  ],
});

describe("syncPipelineIngredients (ADR 0180)", () => {
  it("legger til nye utkast og Matvaretabellen-ingredienser med bevisene sine, én gang", async () => {
    const repos = makeRepos();
    const raw = queue([draft("ing-testsirup")]);
    const first = await syncPipelineIngredients(repos, { raw, corpus });
    expect(first).toMatchObject({ conflicts: [], remaining: 0 });
    expect(first.added).toHaveLength(corpus.length + 1);
    expect(await repos.ingredients.findById(mapId("ing-testsirup"))).toMatchObject({
      status: "draft",
    });
    const carrot = await repos.ingredients.findById(mapId("ing-mvt-gulrot"));
    expect(carrot!.evidenceIds.length).toBeGreaterThan(0);
    expect(await repos.evidence.findById(carrot!.evidenceIds[0]!)).not.toBeNull();

    const again = await syncPipelineIngredients(repos, { raw, corpus });
    expect(again).toMatchObject({ added: [], conflicts: [], remaining: 0 });
  });

  it("får med hvert utkast oppskriftene i den committede fil-køen bruker, uten navnekollisjoner (#607)", async () => {
    const repos = makeRepos();
    const raw = loadPipelineCorpus();
    const { conflicts } = await syncPipelineIngredients(repos, { raw, corpus });
    expect(conflicts).toEqual([]);
    const inDatabase = new Set((await repos.ingredients.list()).map((ingredient) => ingredient.id));
    const used = new Set(
      raw.recipes.flatMap((recipe) =>
        Recipe.parse(recipe).ingredients.map((line) => line.ingredientId),
      ),
    );
    const missing = raw.ingredientDrafts
      .map((value) => Ingredient.parse(value).id)
      .filter((id) => used.has(id) && !inDatabase.has(mapId(id)));
    expect(missing).toEqual([]);
  });

  it("endrer aldri en rad som finnes, og tar ikke inn publiserte eller kolliderende utkast", async () => {
    const repos = makeRepos();
    const edited = draft(mapId("ing-testsirup"), {
      slug: "testsirup",
      canonicalName: "Redigert navn",
    });
    await repos.ingredients.save(edited);
    const { added, conflicts } = await syncPipelineIngredients(repos, {
      corpus,
      raw: queue([
        draft("ing-testsirup"),
        draft("ing-publisert", { status: "needs_review" }),
        draft("ing-annen-id", { slug: "testsirup", canonicalName: "Kollisjon" }),
      ]),
    });
    expect(added).toHaveLength(corpus.length);
    expect(conflicts).toEqual(["Kollisjon"]);
    expect(await repos.ingredients.findById(mapId("ing-testsirup"))).toMatchObject({
      canonicalName: "Redigert navn",
    });
    expect(await repos.ingredients.findById(mapId("ing-publisert"))).toBeNull();
  });

  it("utelater et utkast ingen oppskrift bruker lenger, og sier hvilket det er", async () => {
    const repos = makeRepos();
    const raw = queue([draft("ing-brukt"), draft("ing-rettet-bort")], ["ing-brukt"]);
    const { added, unusedDraftIds } = await syncPipelineIngredients(repos, { raw, corpus: [] });
    expect(added).toEqual(["brukt"]);
    expect(unusedDraftIds).toEqual([mapId("ing-rettet-bort")]);
    // En tilpasning som ikke er lagt inn ennå, teller også som bruk.
    const adapted = { ...raw, adaptedIngredientIds: new Set(["ing-rettet-bort"]) };
    expect(await syncPipelineIngredients(repos, { raw: adapted, corpus: [] })).toMatchObject({
      added: ["rettet-bort"],
      unusedDraftIds: [],
    });
  });

  it("et avbrudd midt i en ingrediens fullføres av neste kall, også kildesporingen", async () => {
    const repos = makeRepos();
    const upsert = repos.attributeProvenance.upsert.bind(repos.attributeProvenance);
    repos.attributeProvenance.upsert = async () => {
      throw new Error("avbrutt");
    };
    const raw = queue([]);
    await expect(syncPipelineIngredients(repos, { raw, corpus })).rejects.toThrow("avbrutt");
    repos.attributeProvenance.upsert = upsert;
    const { added } = await syncPipelineIngredients(repos, { raw, corpus });
    expect(added).toHaveLength(corpus.length);
    expect((await repos.attributeProvenance.list()).length).toBeGreaterThan(0);
  });

  it("stopper når tiden er ute, og neste kall tar resten", async () => {
    const repos = makeRepos();
    const raw = queue([draft("ing-a"), draft("ing-b")]);
    let calls = 0;
    const first = await syncPipelineIngredients(repos, {
      raw,
      corpus,
      hasTimeLeft: () => calls++ < 1,
    });
    expect(first).toMatchObject({ added: ["a"], conflicts: [], remaining: corpus.length + 1 });
    expect((await syncPipelineIngredients(repos, { raw, corpus })).remaining).toBe(0);
  });
});

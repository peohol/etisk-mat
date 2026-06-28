import { describe, expect, it } from "vitest";
import { Ingredient } from "@etisk-mat/domain";
import { SupabaseIngredientRepository } from "./ingredientRepository";
import {
  fromIngredientRow,
  toIngredientRow,
  type IngredientRow,
  type IngredientRowStore,
  type StoredIngredient,
} from "./ingredientRow";
import type { ProvenanceRunReferenceChecker } from "./provenanceRunReferenceChecker";
import type { EvidenceReferenceChecker } from "./referenceChecker";
import {
  DuplicateEntityError,
  EntityNotFoundError,
  RepositoryError,
  RepositoryValidationError,
} from "../errors";

const ING_UUID = "44444444-4444-4444-8444-444444444444";
const EV_UUID = "55555555-5555-4555-8555-555555555555";
const RUN_UUID = "99999999-9999-4999-8999-999999999999";
const TS = "2026-06-07T00:00:00.000Z";

class FakeIngredientStore implements IngredientRowStore {
  readonly entries = new Map<string, StoredIngredient>();
  async insert(row: IngredientRow, evidenceIds: string[]): Promise<void> {
    if (this.entries.has(row.id)) {
      throw new DuplicateEntityError("Ingredient", row.id);
    }
    this.entries.set(row.id, { row, evidenceIds: [...evidenceIds] });
  }
  async upsert(row: IngredientRow, evidenceIds: string[]): Promise<void> {
    this.entries.set(row.id, { row, evidenceIds: [...evidenceIds] });
  }
  async selectById(id: string): Promise<StoredIngredient | null> {
    return this.entries.get(id) ?? null;
  }
  async selectAll(): Promise<StoredIngredient[]> {
    return [...this.entries.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.entries.delete(id);
  }
}

const evidenceExists: EvidenceReferenceChecker = { evidenceExists: async () => true };
const evidenceMissing: EvidenceReferenceChecker = { evidenceExists: async () => false };
const provenanceExists: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => true };
const provenanceMissing: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => false };

function setup(
  opts: {
    evidence?: EvidenceReferenceChecker;
    provenanceRuns?: ProvenanceRunReferenceChecker;
    environment?: "production" | "fixture";
  } = {},
) {
  const {
    evidence = evidenceExists,
    provenanceRuns = provenanceExists,
    environment = "production",
  } = opts;
  const store = new FakeIngredientStore();
  const repo = new SupabaseIngredientRepository(store, evidence, provenanceRuns, {
    context: { environment },
  });
  return { store, repo };
}

function ingredientInput(
  id: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    canonicalName: "Havregryn",
    slug: "havregryn",
    category: "korn",
    evidenceIds: [],
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

describe("toIngredientRow / fromIngredientRow", () => {
  it("round-trip med evidenceIds", () => {
    const ingredient = Ingredient.parse(ingredientInput(ING_UUID, { evidenceIds: [EV_UUID] }));
    const row = toIngredientRow(ingredient);
    expect(row.canonical_name).toBe("Havregryn");
    expect(row.density_gram_per_ml).toBeNull();
    expect(row.provenance_run_id).toBeNull();
    expect(fromIngredientRow(row, ingredient.evidenceIds)).toEqual(ingredient);
  });

  it("round-trip med provenanceRunId", () => {
    const ingredient = Ingredient.parse(
      ingredientInput(ING_UUID, { evidenceIds: [EV_UUID], provenanceRunId: RUN_UUID }),
    );
    const row = toIngredientRow(ingredient);
    expect(row.provenance_run_id).toBe(RUN_UUID);
    expect(fromIngredientRow(row, ingredient.evidenceIds)).toEqual(ingredient);
  });
});

describe("SupabaseIngredientRepository (fake store)", () => {
  it("lagrer en ingrediens med evidenceIds og leser den tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(ingredientInput(ING_UUID, { evidenceIds: [EV_UUID] }));
    expect(saved.evidenceIds).toEqual([EV_UUID]);
    expect(saved.provenanceRunId).toBeUndefined();
    const loaded = await repo.getById(ING_UUID);
    expect(loaded).toEqual(saved);
  });

  it("lagrer en ingrediens med provenanceRunId og leser den tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(ingredientInput(ING_UUID, { provenanceRunId: RUN_UUID }));
    expect(saved.provenanceRunId).toBe(RUN_UUID);
    const loaded = await repo.getById(ING_UUID);
    expect(loaded.provenanceRunId).toBe(RUN_UUID);
    expect(loaded).toEqual(saved);
  });

  it("avviser evidenceId som ikke finnes (referanse-pre-sjekk)", async () => {
    const { repo, store } = setup({ evidence: evidenceMissing });
    await expect(
      repo.save(ingredientInput(ING_UUID, { evidenceIds: [EV_UUID] })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID provenanceRunId før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(ingredientInput(ING_UUID, { provenanceRunId: "run-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser provenanceRunId som ikke finnes", async () => {
    const { repo, store } = setup({ provenanceRuns: provenanceMissing });
    await expect(
      repo.save(ingredientInput(ING_UUID, { provenanceRunId: RUN_UUID })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser fixture-ID under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(repo.save(ingredientInput("ing-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID evidenceId under produksjonspolicy, før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(ingredientInput(ING_UUID, { evidenceIds: ["ev-1"] })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser publisert ingrediens uten bevis (Zod)", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(ingredientInput(ING_UUID, { status: "published", evidenceIds: [] })),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.entries.size).toBe(0);
  });

  it("getById kaster EntityNotFoundError; findById gir null for ikke-UUID", async () => {
    const { repo } = setup();
    await expect(repo.getById(ING_UUID)).rejects.toBeInstanceOf(EntityNotFoundError);
    expect(await repo.findById("ing-1")).toBeNull();
  });

  it("godtar fixture-ID-er under fixture-policy", async () => {
    const { repo, store } = setup({ environment: "fixture" });
    const saved = await repo.save(ingredientInput("ing-1", { evidenceIds: ["ev-1"] }));
    expect(saved.id).toBe("ing-1");
    expect(store.entries.size).toBe(1);
  });

  it("behandler evidenceIds som et sett (dedupliserer)", async () => {
    const { repo, store } = setup();
    const saved = await repo.save(ingredientInput(ING_UUID, { evidenceIds: [EV_UUID, EV_UUID] }));
    expect(saved.evidenceIds).toEqual([EV_UUID]);
    expect(store.entries.get(ING_UUID)?.evidenceIds).toEqual([EV_UUID]);
  });

  it("etterlater ingen ingrediensrad hvis lagringen feiler (atomisk kontrakt)", async () => {
    class FailingStore extends FakeIngredientStore {
      override async insert(_row: IngredientRow, _evidenceIds: string[]): Promise<void> {
        throw new RepositoryError("simulert link-feil");
      }
    }
    const store = new FailingStore();
    const repo = new SupabaseIngredientRepository(store, evidenceExists, provenanceExists, {
      context: { environment: "production" },
    });
    await expect(
      repo.save(ingredientInput(ING_UUID, { evidenceIds: [EV_UUID] })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });
});

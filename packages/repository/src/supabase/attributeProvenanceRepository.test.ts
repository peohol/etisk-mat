import { describe, expect, it } from "vitest";
import { AttributeProvenance } from "@etisk-mat/domain";
import { SupabaseAttributeProvenanceRepository } from "./attributeProvenanceRepository";
import {
  fromAttributeProvenanceRow,
  toAttributeProvenanceRow,
  type AttributeProvenanceRow,
  type AttributeProvenanceRowStore,
  type AttributeReferenceChecker,
  type StoredAttributeProvenance,
} from "./attributeProvenanceRow";
import {
  DuplicateEntityError,
  EntityNotFoundError,
  RepositoryError,
  RepositoryValidationError,
} from "../errors";

const ATTR_UUID = "11111111-1111-4111-8111-111111111111";
const SUBJECT_UUID = "22222222-2222-4222-8222-222222222222";
const EV_UUID = "33333333-3333-4333-8333-333333333333";
const SRC_UUID = "66666666-6666-4666-8666-666666666666";
const RUN_UUID = "77777777-7777-4777-8777-777777777777";
const TS = "2026-06-07T00:00:00.000Z";

class FakeAttributeProvenanceStore implements AttributeProvenanceRowStore {
  readonly entries = new Map<string, StoredAttributeProvenance>();
  async insert(
    row: AttributeProvenanceRow,
    evidenceIds: string[],
    sourceIds: string[],
  ): Promise<void> {
    if (this.entries.has(row.id)) {
      throw new DuplicateEntityError("AttributeProvenance", row.id);
    }
    this.entries.set(row.id, { row, evidenceIds: [...evidenceIds], sourceIds: [...sourceIds] });
  }
  async upsert(
    row: AttributeProvenanceRow,
    evidenceIds: string[],
    sourceIds: string[],
  ): Promise<void> {
    this.entries.set(row.id, { row, evidenceIds: [...evidenceIds], sourceIds: [...sourceIds] });
  }
  async selectById(id: string): Promise<StoredAttributeProvenance | null> {
    return this.entries.get(id) ?? null;
  }
  async selectAll(): Promise<StoredAttributeProvenance[]> {
    return [...this.entries.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.entries.delete(id);
  }
}

function checker(overrides: Partial<AttributeReferenceChecker> = {}): AttributeReferenceChecker {
  return {
    evidenceExists: async () => true,
    sourceSnapshotExists: async () => true,
    provenanceRunExists: async () => true,
    ...overrides,
  };
}

function setup(
  references: AttributeReferenceChecker = checker(),
  environment: "production" | "fixture" = "production",
) {
  const store = new FakeAttributeProvenanceStore();
  const repo = new SupabaseAttributeProvenanceRepository(store, references, {
    context: { environment },
  });
  return { store, repo };
}

function attrInput(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    subjectType: "ingredient",
    subjectId: SUBJECT_UUID,
    attribute: "densityGramPerMl",
    value: 1.03,
    valueUnit: "g/ml",
    evidenceIds: [EV_UUID],
    sourceIds: [],
    confidence: 0.6,
    provenanceRunId: RUN_UUID,
    createdAt: TS,
    ...overrides,
  };
}

describe("toAttributeProvenanceRow / fromAttributeProvenanceRow", () => {
  it("round-trip med evidence- og kilde-id-er", () => {
    const attr = AttributeProvenance.parse(
      attrInput(ATTR_UUID, { evidenceIds: [EV_UUID], sourceIds: [SRC_UUID] }),
    );
    const row = toAttributeProvenanceRow(attr);
    expect(row.subject_type).toBe("ingredient");
    expect(row.attribute).toBe("densityGramPerMl");
    expect(row.value).toBe(1.03);
    expect(row.provenance_run_id).toBe(RUN_UUID);
    expect(fromAttributeProvenanceRow(row, attr.evidenceIds, attr.sourceIds)).toEqual(attr);
  });

  it("mapper utelatte felter til null", () => {
    const attr = AttributeProvenance.parse(
      attrInput(ATTR_UUID, { value: undefined, valueUnit: undefined, provenanceRunId: undefined }),
    );
    const row = toAttributeProvenanceRow(attr);
    expect(row.value).toBeNull();
    expect(row.value_unit).toBeNull();
    expect(row.provenance_run_id).toBeNull();
    expect(row.notes).toBeNull();
  });
});

describe("SupabaseAttributeProvenanceRepository (fake store)", () => {
  it("lagrer en attributt-provenance og leser den tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(attrInput(ATTR_UUID));
    const loaded = await repo.getById(ATTR_UUID);
    expect(loaded.attribute).toBe("densityGramPerMl");
    expect(loaded.evidenceIds).toEqual([EV_UUID]);
    expect(loaded.provenanceRunId).toBe(RUN_UUID);
    expect(loaded).toEqual(saved);
  });

  it("lagrer med bare sourceIds (uten bevis)", async () => {
    const { repo, store } = setup();
    const saved = await repo.save(
      attrInput(ATTR_UUID, { evidenceIds: [], sourceIds: [SRC_UUID] }),
    );
    expect(saved.sourceIds).toEqual([SRC_UUID]);
    expect(saved.evidenceIds).toEqual([]);
    expect(store.entries.get(ATTR_UUID)?.sourceIds).toEqual([SRC_UUID]);
  });

  it("avviser uten bevis og uten kilde (Zod-refine)", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(attrInput(ATTR_UUID, { evidenceIds: [], sourceIds: [] })),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID id under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(repo.save(attrInput("attr-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID subjectId før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(attrInput(ATTR_UUID, { subjectId: "ingredient-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID evidenceId før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(attrInput(ATTR_UUID, { evidenceIds: ["ev-1"] })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID sourceId før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(attrInput(ATTR_UUID, { evidenceIds: [], sourceIds: ["src-1"] })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID provenanceRunId før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(attrInput(ATTR_UUID, { provenanceRunId: "run-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser evidenceId som ikke finnes", async () => {
    const { repo, store } = setup(checker({ evidenceExists: async () => false }));
    await expect(repo.save(attrInput(ATTR_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser sourceId (snapshot) som ikke finnes", async () => {
    const { repo, store } = setup(checker({ sourceSnapshotExists: async () => false }));
    await expect(
      repo.save(attrInput(ATTR_UUID, { evidenceIds: [], sourceIds: [SRC_UUID] })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser provenanceRunId som ikke finnes", async () => {
    const { repo, store } = setup(checker({ provenanceRunExists: async () => false }));
    await expect(repo.save(attrInput(ATTR_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("behandler evidence/source som sett (dedupliserer)", async () => {
    const { repo, store } = setup();
    const saved = await repo.save(
      attrInput(ATTR_UUID, { evidenceIds: [EV_UUID, EV_UUID], sourceIds: [SRC_UUID, SRC_UUID] }),
    );
    expect(saved.evidenceIds).toEqual([EV_UUID]);
    expect(saved.sourceIds).toEqual([SRC_UUID]);
    expect(store.entries.get(ATTR_UUID)?.evidenceIds).toEqual([EV_UUID]);
    expect(store.entries.get(ATTR_UUID)?.sourceIds).toEqual([SRC_UUID]);
  });

  it("etterlater ingen rad hvis lagringen feiler (atomisk kontrakt)", async () => {
    class FailingStore extends FakeAttributeProvenanceStore {
      override async insert(): Promise<void> {
        throw new RepositoryError("simulert koblingstabell-feil");
      }
    }
    const store = new FailingStore();
    const repo = new SupabaseAttributeProvenanceRepository(store, checker(), {
      context: { environment: "production" },
    });
    await expect(repo.save(attrInput(ATTR_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("read-id-guard: ukjent/ikke-UUID id", async () => {
    const { repo } = setup();
    expect(await repo.findById("attr-1")).toBeNull();
    await expect(repo.getById("attr-1")).rejects.toBeInstanceOf(EntityNotFoundError);
    await expect(repo.delete("attr-1")).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it("godtar fixture-ID-er under fixture-policy", async () => {
    const { repo, store } = setup(checker(), "fixture");
    const saved = await repo.save(
      attrInput("attr-1", { evidenceIds: ["ev-1"], provenanceRunId: undefined }),
    );
    expect(saved.id).toBe("attr-1");
    expect(store.entries.size).toBe(1);
  });
});

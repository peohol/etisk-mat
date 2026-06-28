import { describe, expect, it } from "vitest";
import { SupabaseScoreRepository } from "./scoreRepository";
import {
  fromScoreRow,
  ScoreRecord,
  toScoreRow,
  type ScoreRow,
  type ScoreRowStore,
} from "./scoreRow";
import type { ProvenanceRunReferenceChecker } from "./provenanceRunReferenceChecker";
import {
  DuplicateEntityError,
  EntityNotFoundError,
  RepositoryError,
  RepositoryValidationError,
} from "../errors";

const SCORE_UUID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const SUBJECT_UUID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const RUN_UUID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const TS = "2026-06-07T00:00:00.000Z";

class FakeScoreStore implements ScoreRowStore {
  readonly rows = new Map<string, ScoreRow>();
  async insert(row: ScoreRow): Promise<void> {
    if (this.rows.has(row.id)) {
      throw new DuplicateEntityError("Score", row.id);
    }
    this.rows.set(row.id, row);
  }
  async upsert(row: ScoreRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<ScoreRow | null> {
    return this.rows.get(id) ?? null;
  }
  async selectAll(): Promise<ScoreRow[]> {
    return [...this.rows.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

const existsChecker: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => true };
const missingChecker: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => false };

function scoreInput(): Record<string, unknown> {
  return {
    subjectType: "recipe",
    subjectId: SUBJECT_UUID,
    dimension: "health",
    basis: "per_serving",
    value: 60,
    confidence: 0.5,
    formulaVersion: "health@0.1.0-placeholder",
    computedAt: TS,
    explanation: { summary: "Eksempel-skår." },
    isExampleData: true,
  };
}

function recordInput(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    score: scoreInput(),
    provenanceRunId: RUN_UUID,
    ...overrides,
  };
}

function setup(
  checker: ProvenanceRunReferenceChecker = existsChecker,
  environment: "production" | "fixture" = "production",
) {
  const store = new FakeScoreStore();
  const repo = new SupabaseScoreRepository(store, checker, { context: { environment } });
  return { store, repo };
}

describe("toScoreRow / fromScoreRow", () => {
  it("round-trip (inkl. explanation)", () => {
    const record = ScoreRecord.parse(recordInput(SCORE_UUID));
    const row = toScoreRow(record);
    expect(row.subject_type).toBe("recipe");
    expect(row.provenance_run_id).toBe(RUN_UUID);
    expect(fromScoreRow(row)).toEqual(record);
  });
});

describe("SupabaseScoreRepository (fake store)", () => {
  it("lagrer en skår og leser den tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(recordInput(SCORE_UUID));
    const loaded = await repo.getById(SCORE_UUID);
    expect(loaded.score.value).toBe(60);
    expect(loaded.score.explanation.summary).toBe("Eksempel-skår.");
    expect(loaded.provenanceRunId).toBe(RUN_UUID);
    expect(loaded).toEqual(saved);
  });

  it("lagrer uten provenanceRunId", async () => {
    const { repo, store } = setup();
    const saved = await repo.save(recordInput(SCORE_UUID, { provenanceRunId: undefined }));
    expect(saved.provenanceRunId).toBeUndefined();
    expect(store.rows.size).toBe(1);
  });

  it("avviser ikke-UUID score-id under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(repo.save(recordInput("score-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("avviser ikke-UUID subjectId før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(recordInput(SCORE_UUID, { score: { ...scoreInput(), subjectId: "recipe-1" } })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("avviser provenanceRunId som ikke finnes", async () => {
    const { repo, store } = setup(missingChecker);
    await expect(repo.save(recordInput(SCORE_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("avviser value utenfor 0–100 (Zod)", async () => {
    const { repo } = setup();
    await expect(
      repo.save(recordInput(SCORE_UUID, { score: { ...scoreInput(), value: 150 } })),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("avviser confidence utenfor 0–1 (Zod)", async () => {
    const { repo } = setup();
    await expect(
      repo.save(recordInput(SCORE_UUID, { score: { ...scoreInput(), confidence: 1.5 } })),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("read-id-guard: ukjent/ikke-UUID id", async () => {
    const { repo } = setup();
    expect(await repo.findById("score-1")).toBeNull();
    await expect(repo.getById("score-1")).rejects.toBeInstanceOf(EntityNotFoundError);
    await expect(repo.delete("score-1")).rejects.toBeInstanceOf(EntityNotFoundError);
  });
});

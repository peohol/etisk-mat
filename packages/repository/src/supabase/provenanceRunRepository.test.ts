import { describe, expect, it } from "vitest";
import { SupabaseProvenanceRunRepository } from "./provenanceRunRepository";
import type { ProvenanceRunRowStore, ProvenanceRunWrite } from "./provenanceRunRow";
import type { EvidenceReferenceChecker, SourceSnapshotReferenceChecker } from "./referenceChecker";
import { DuplicateEntityError, RepositoryError, RepositoryValidationError } from "../errors";

const RUN_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STEP1_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STEP2_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SNAP_UUID = "11111111-1111-4111-8111-111111111111";
const EV_UUID = "22222222-2222-4222-8222-222222222222";
const ENTITY_UUID = "33333333-3333-4333-8333-333333333333";
const TS = "2026-06-07T00:00:00.000Z";

class FakeProvenanceStore implements ProvenanceRunRowStore {
  readonly entries = new Map<string, ProvenanceRunWrite>();
  async insert(data: ProvenanceRunWrite): Promise<void> {
    if (this.entries.has(data.run.id)) {
      throw new DuplicateEntityError("ProvenanceRun", data.run.id);
    }
    this.entries.set(data.run.id, data);
  }
  async upsert(data: ProvenanceRunWrite): Promise<void> {
    this.entries.set(data.run.id, data);
  }
  async selectById(id: string): Promise<ProvenanceRunWrite | null> {
    return this.entries.get(id) ?? null;
  }
  async selectAll(): Promise<ProvenanceRunWrite[]> {
    return [...this.entries.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.entries.delete(id);
  }
}

const sourceExists: SourceSnapshotReferenceChecker = { sourceSnapshotExists: async () => true };
const sourceMissing: SourceSnapshotReferenceChecker = { sourceSnapshotExists: async () => false };
const evidenceExists: EvidenceReferenceChecker = { evidenceExists: async () => true };
const evidenceMissing: EvidenceReferenceChecker = { evidenceExists: async () => false };

function runInput(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    runType: "scoring",
    status: "succeeded",
    createdBy: "agent",
    startedAt: TS,
    completedAt: TS,
    outputHash: "run-hash",
    promptVersion: { promptKey: "scoring", version: "0.1.0" },
    modelRef: { provider: "example", name: "example-model" },
    steps: [
      { id: STEP1_UUID, stepType: "translation", status: "succeeded" },
      {
        id: STEP2_UUID,
        stepType: "validation",
        status: "succeeded",
        output: {
          schemaName: "Recipe",
          schemaVersion: "0.2.0",
          validated: true,
          outputHash: "step-hash",
          storedEntityIds: [ENTITY_UUID],
        },
      },
    ],
    outputs: [
      {
        schemaName: "Score",
        schemaVersion: "0.1.0",
        validated: true,
        storedEntityIds: [ENTITY_UUID],
      },
    ],
    sourceIds: [SNAP_UUID],
    evidenceIds: [EV_UUID],
    ...overrides,
  };
}

function setup(
  opts: {
    sources?: SourceSnapshotReferenceChecker;
    evidence?: EvidenceReferenceChecker;
    environment?: "production" | "fixture";
  } = {},
) {
  const { sources = sourceExists, evidence = evidenceExists, environment = "production" } = opts;
  const store = new FakeProvenanceStore();
  const repo = new SupabaseProvenanceRunRepository(store, sources, evidence, {
    context: { environment },
  });
  return { store, repo };
}

describe("SupabaseProvenanceRunRepository (fake store)", () => {
  it("lagrer en kjøring med steps/outputs/kilder/bevis og leser den tilbake (rekkefølge)", async () => {
    const { repo } = setup();
    const saved = await repo.save(runInput(RUN_UUID));
    const loaded = await repo.getById(RUN_UUID);
    expect(loaded.steps).toHaveLength(2);
    expect(loaded.steps[0]?.id).toBe(STEP1_UUID);
    expect(loaded.steps[1]?.id).toBe(STEP2_UUID);
    expect(loaded.steps[1]?.output?.storedEntityIds).toEqual([ENTITY_UUID]);
    expect(loaded.outputs).toHaveLength(1);
    expect(loaded.sourceIds).toEqual([SNAP_UUID]);
    expect(loaded.evidenceIds).toEqual([EV_UUID]);
    expect(loaded).toEqual(saved);
  });

  it("avviser succeeded uten outputHash (Zod)", async () => {
    const { repo, store } = setup();
    await expect(repo.save(runInput(RUN_UUID, { outputHash: undefined }))).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
    expect(store.entries.size).toBe(0);
  });

  it("avviser AgentOutput med storedEntityIds men validated=false (Zod)", async () => {
    const { repo } = setup();
    await expect(
      repo.save(
        runInput(RUN_UUID, {
          outputs: [
            {
              schemaName: "Score",
              schemaVersion: "0.1.0",
              validated: false,
              storedEntityIds: [ENTITY_UUID],
            },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("avviser fixture-ID under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(repo.save(runInput("run-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID step.id før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(
        runInput(RUN_UUID, {
          steps: [{ id: "step-1", stepType: "translation", status: "succeeded" }],
        }),
      ),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID sourceId/evidenceId før DB", async () => {
    const a = setup();
    await expect(a.repo.save(runInput(RUN_UUID, { sourceIds: ["src-1"] }))).rejects.toBeInstanceOf(
      RepositoryError,
    );
    expect(a.store.entries.size).toBe(0);

    const b = setup();
    await expect(b.repo.save(runInput(RUN_UUID, { evidenceIds: ["ev-1"] }))).rejects.toBeInstanceOf(
      RepositoryError,
    );
    expect(b.store.entries.size).toBe(0);
  });

  it("avviser sourceId (snapshot) som ikke finnes (referanse-pre-sjekk)", async () => {
    const { repo, store } = setup({ sources: sourceMissing });
    await expect(repo.save(runInput(RUN_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser evidenceId som ikke finnes (referanse-pre-sjekk)", async () => {
    const { repo, store } = setup({ evidence: evidenceMissing });
    await expect(repo.save(runInput(RUN_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("etterlater ingen kjøring hvis lagringen feiler (atomisk kontrakt)", async () => {
    class FailingStore extends FakeProvenanceStore {
      override async insert(_data: ProvenanceRunWrite): Promise<void> {
        throw new RepositoryError("simulert barn-feil");
      }
    }
    const store = new FailingStore();
    const repo = new SupabaseProvenanceRunRepository(store, sourceExists, evidenceExists, {
      context: { environment: "production" },
    });
    await expect(repo.save(runInput(RUN_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });
});

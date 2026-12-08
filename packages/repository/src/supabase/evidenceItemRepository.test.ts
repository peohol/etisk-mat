import { describe, expect, it } from "vitest";
import { EvidenceItem, SourceMetadata } from "@etisk-mat/domain";
import { SupabaseEvidenceItemRepository } from "./evidenceItemRepository";
import {
  fromEvidenceItemRow,
  matchesEvidenceQuery,
  toEvidenceItemRow,
  type EvidenceItemQuery,
  type EvidenceItemRow,
  type EvidenceItemRowStore,
} from "./evidenceItemRow";
import {
  toSourceSnapshotRow,
  type SourceSnapshotRow,
  type SourceSnapshotRowStore,
} from "./sourceSnapshotRow";
import type { ReferenceChecker } from "./referenceChecker";
import type { ProvenanceRunReferenceChecker } from "./provenanceRunReferenceChecker";
import { DuplicateEntityError, RepositoryError, RepositoryValidationError } from "../errors";

const EV_UUID = "33333333-3333-4333-8333-333333333333";
const SNAP_UUID = "11111111-1111-4111-8111-111111111111";
const RECORD_UUID = "22222222-2222-4222-8222-222222222222";
const RUN_UUID = "99999999-9999-4999-8999-999999999999";
const TS = "2026-06-07T00:00:00.000Z";

class FakeEvidenceStore implements EvidenceItemRowStore {
  readonly rows = new Map<string, EvidenceItemRow>();
  async insert(row: EvidenceItemRow): Promise<void> {
    if (this.rows.has(row.id)) {
      throw new DuplicateEntityError("EvidenceItem", row.id);
    }
    this.rows.set(row.id, row);
  }
  async upsert(row: EvidenceItemRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<EvidenceItemRow | null> {
    return this.rows.get(id) ?? null;
  }
  async selectAll(): Promise<EvidenceItemRow[]> {
    return [...this.rows.values()];
  }
  async selectWhere(query: EvidenceItemQuery): Promise<EvidenceItemRow[]> {
    return [...this.rows.values()].filter((row) => matchesEvidenceQuery(row, query));
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

class FakeSnapshotStore implements SourceSnapshotRowStore {
  readonly rows = new Map<string, SourceSnapshotRow>();
  selectByIdCalls = 0;
  async insert(row: SourceSnapshotRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async upsert(row: SourceSnapshotRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<SourceSnapshotRow | null> {
    this.selectByIdCalls += 1;
    return this.rows.get(id) ?? null;
  }
  async selectAll(): Promise<SourceSnapshotRow[]> {
    return [...this.rows.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

const approvingChecker: ReferenceChecker = {
  sourceRecordExists: async () => true,
  sourceRecordIsApproved: async () => true,
  sourceSnapshotExists: async () => true,
};

const notApprovedChecker: ReferenceChecker = {
  sourceRecordExists: async () => true,
  sourceRecordIsApproved: async () => false,
  sourceSnapshotExists: async () => true,
};

const provenanceExists: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => true };
const provenanceMissing: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => false };

function sourceInput(): Record<string, unknown> {
  return {
    id: SNAP_UUID,
    sourceRecordId: RECORD_UUID,
    sourceType: "database",
    title: "Eksempel-snapshot",
    retrievedAt: TS,
  };
}

function evidenceInput(
  id: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    claim: "Eksempelpåstand for test.",
    source: sourceInput(),
    confidence: 0.5,
    retrievedAt: TS,
    ...overrides,
  };
}

function setup(
  checker: ReferenceChecker = approvingChecker,
  environment: "production" | "fixture" = "production",
  seedSnapshot = true,
  provenanceRuns: ProvenanceRunReferenceChecker = provenanceExists,
) {
  const evidenceStore = new FakeEvidenceStore();
  const snapshotStore = new FakeSnapshotStore();
  if (seedSnapshot) {
    // Seed snapshotet slik at referansesjekk og lesing bruker det lagrede snapshotet.
    snapshotStore.rows.set(SNAP_UUID, toSourceSnapshotRow(SourceMetadata.parse(sourceInput())));
  }
  const repo = new SupabaseEvidenceItemRepository(
    evidenceStore,
    snapshotStore,
    checker,
    provenanceRuns,
    { context: { environment } },
  );
  return { evidenceStore, snapshotStore, repo };
}

describe("toEvidenceItemRow / fromEvidenceItemRow", () => {
  it("round-trip med oppgitt kilde", () => {
    const source = SourceMetadata.parse(sourceInput());
    const evidence = EvidenceItem.parse(
      evidenceInput(EV_UUID, {
        value: 2.1,
        valueUnit: "kg_co2e",
        valueBasis: "per_kg",
        dimension: "environment",
      }),
    );
    const row = toEvidenceItemRow(evidence);
    expect(row.source_snapshot_id).toBe(SNAP_UUID);
    expect(fromEvidenceItemRow(row, source)).toEqual(evidence);
  });
});

describe("SupabaseEvidenceItemRepository (fakes)", () => {
  it("avviser tallbevis uten valueUnit/valueBasis (Zod) før DB", async () => {
    const { repo, evidenceStore } = setup();
    await expect(repo.save(evidenceInput(EV_UUID, { value: 2.1 }))).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
    expect(evidenceStore.rows.size).toBe(0);
  });

  it("avviser fixture-ID under produksjonspolicy", async () => {
    const { repo } = setup();
    await expect(repo.save(evidenceInput("ev-1"))).rejects.toBeInstanceOf(RepositoryError);
  });

  it("avviser EvidenceItem når lagret snapshot peker på ikke-approved kilde", async () => {
    const { repo, evidenceStore } = setup(notApprovedChecker);
    await expect(repo.save(evidenceInput(EV_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(evidenceStore.rows.size).toBe(0);
  });

  it("avviser når lagret snapshot mangler", async () => {
    const { repo, evidenceStore } = setup(approvingChecker, "production", false);
    await expect(repo.save(evidenceInput(EV_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(evidenceStore.rows.size).toBe(0);
  });

  it("validerer approval mot lagret snapshot, ikke innebygd source", async () => {
    // Embedded source utelater sourceRecordId, men det lagrede snapshotet peker på en
    // ikke-approved kilde. Skal avvises – ingen omgåelse via embedded source.
    const { repo, evidenceStore } = setup(notApprovedChecker);
    const sourceWithoutRecord = {
      id: SNAP_UUID,
      sourceType: "database",
      title: "Eksempel-snapshot",
      retrievedAt: TS,
    };
    await expect(
      repo.save(evidenceInput(EV_UUID, { source: sourceWithoutRecord })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(evidenceStore.rows.size).toBe(0);
  });

  it("godtar EvidenceItem med approved kilde og eksisterende snapshot, og leser tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(
      evidenceInput(EV_UUID, { value: 1, valueUnit: "g", valueBasis: "per_100g" }),
    );
    expect(saved.id).toBe(EV_UUID);
    const loaded = await repo.getById(EV_UUID);
    expect(loaded.source.id).toBe(SNAP_UUID);
    expect(loaded).toEqual(saved);
  });

  it("listWhere filtrerer på gjenstand og slår opp hver kilde bare én gang", async () => {
    const { repo, snapshotStore } = setup();
    const subject = "66666666-6666-4666-8666-666666666666";
    await repo.save(evidenceInput(EV_UUID, { subjectType: "ingredient", subjectId: subject }));
    await repo.save(
      evidenceInput("44444444-4444-4444-8444-444444444444", {
        subjectType: "ingredient",
        subjectId: subject,
      }),
    );
    await repo.save(evidenceInput("55555555-5555-4555-8555-555555555555"));
    snapshotStore.selectByIdCalls = 0;
    const found = await repo.listWhere({ subjectId: subject });
    expect(found.map((item) => item.id).sort()).toEqual(
      [EV_UUID, "44444444-4444-4444-8444-444444444444"].sort(),
    );
    expect(snapshotStore.selectByIdCalls).toBe(1);
  });

  it("avviser ikke-UUID source.id under produksjonspolicy, før snapshot-store kalles", async () => {
    const { repo, snapshotStore, evidenceStore } = setup();
    const badSource = { id: "snap-1", sourceType: "database", title: "S", retrievedAt: TS };
    await expect(repo.save(evidenceInput(EV_UUID, { source: badSource }))).rejects.toBeInstanceOf(
      RepositoryError,
    );
    expect(snapshotStore.selectByIdCalls).toBe(0);
    expect(evidenceStore.rows.size).toBe(0);
  });

  it("avviser ikke-UUID subjectId under produksjonspolicy, før DB-kall", async () => {
    const { repo, snapshotStore, evidenceStore } = setup();
    await expect(
      repo.save(evidenceInput(EV_UUID, { subjectType: "ingredient", subjectId: "ing-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(snapshotStore.selectByIdCalls).toBe(0);
    expect(evidenceStore.rows.size).toBe(0);
  });

  it("upsert med ikke-UUID source.id avvises før snapshot-store kalles", async () => {
    const { repo, snapshotStore } = setup();
    const badSource = { id: "snap-1", sourceType: "database", title: "S", retrievedAt: TS };
    await expect(repo.upsert(evidenceInput(EV_UUID, { source: badSource }))).rejects.toBeInstanceOf(
      RepositoryError,
    );
    expect(snapshotStore.selectByIdCalls).toBe(0);
  });

  it("lagrer EvidenceItem med provenanceRunId og leser det tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(evidenceInput(EV_UUID, { provenanceRunId: RUN_UUID }));
    expect(saved.provenanceRunId).toBe(RUN_UUID);
    const loaded = await repo.getById(EV_UUID);
    expect(loaded.provenanceRunId).toBe(RUN_UUID);
    expect(loaded).toEqual(saved);
  });

  it("tillater utelatt provenanceRunId", async () => {
    const { repo } = setup();
    const saved = await repo.save(evidenceInput(EV_UUID));
    expect(saved.provenanceRunId).toBeUndefined();
  });

  it("avviser ikke-UUID provenanceRunId før DB", async () => {
    const { repo, evidenceStore } = setup();
    await expect(
      repo.save(evidenceInput(EV_UUID, { provenanceRunId: "run-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(evidenceStore.rows.size).toBe(0);
  });

  it("avviser provenanceRunId som ikke finnes", async () => {
    const { repo, evidenceStore } = setup(approvingChecker, "production", true, provenanceMissing);
    await expect(
      repo.save(evidenceInput(EV_UUID, { provenanceRunId: RUN_UUID })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(evidenceStore.rows.size).toBe(0);
  });
});

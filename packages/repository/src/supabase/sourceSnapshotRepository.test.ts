import { describe, expect, it } from "vitest";
import { SourceMetadata } from "@etisk-mat/domain";
import { SupabaseSourceSnapshotRepository } from "./sourceSnapshotRepository";
import {
  fromSourceSnapshotRow,
  toSourceSnapshotRow,
  type SourceSnapshotRow,
  type SourceSnapshotRowStore,
} from "./sourceSnapshotRow";
import type { SourceRecordReferenceChecker } from "./referenceChecker";
import { DuplicateEntityError, RepositoryError } from "../errors";

const SNAP_UUID = "11111111-1111-4111-8111-111111111111";
const RECORD_UUID = "22222222-2222-4222-8222-222222222222";
const TS = "2026-06-07T00:00:00.000Z";

class FakeSnapshotStore implements SourceSnapshotRowStore {
  readonly rows = new Map<string, SourceSnapshotRow>();
  async insert(row: SourceSnapshotRow): Promise<void> {
    if (this.rows.has(row.id)) {
      throw new DuplicateEntityError("SourceSnapshot", row.id);
    }
    this.rows.set(row.id, row);
  }
  async upsert(row: SourceSnapshotRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<SourceSnapshotRow | null> {
    return this.rows.get(id) ?? null;
  }
  async selectAll(): Promise<SourceSnapshotRow[]> {
    return [...this.rows.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

const sourceRecordExists: SourceRecordReferenceChecker = {
  sourceRecordExists: async () => true,
  sourceRecordIsApproved: async () => true,
};
const sourceRecordMissing: SourceRecordReferenceChecker = {
  sourceRecordExists: async () => false,
  sourceRecordIsApproved: async () => false,
};

function setup(
  sourceRecords: SourceRecordReferenceChecker = sourceRecordExists,
  environment: "production" | "fixture" = "production",
) {
  const store = new FakeSnapshotStore();
  const repo = new SupabaseSourceSnapshotRepository(store, sourceRecords, {
    context: { environment },
  });
  return { store, repo };
}

function snapshotInput(
  id: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    sourceRecordId: RECORD_UUID,
    sourceType: "database",
    title: "Eksempel-snapshot",
    retrievedAt: TS,
    ...overrides,
  };
}

describe("toSourceSnapshotRow / fromSourceSnapshotRow", () => {
  it("round-trip uten tap", () => {
    const meta = SourceMetadata.parse(snapshotInput(SNAP_UUID));
    const row = toSourceSnapshotRow(meta);
    expect(row.source_record_id).toBe(RECORD_UUID);
    expect(row.publisher).toBeNull();
    expect(fromSourceSnapshotRow(row)).toEqual(meta);
  });
});

describe("SupabaseSourceSnapshotRepository (fake store)", () => {
  it("lagrer et snapshot med UUID og leser det tilbake som domenetype", async () => {
    const { repo } = setup();
    const saved = await repo.save(snapshotInput(SNAP_UUID));
    expect(saved.id).toBe(SNAP_UUID);
    expect(await repo.getById(SNAP_UUID)).toEqual(saved);
  });

  it("lagrer snapshot uten sourceRecordId (ingen referansesjekk)", async () => {
    // Selv med en checker som ville avvist, hoppes sjekken over når sourceRecordId mangler.
    const { repo, store } = setup(sourceRecordMissing);
    const saved = await repo.save(snapshotInput(SNAP_UUID, { sourceRecordId: undefined }));
    expect(saved.sourceRecordId).toBeUndefined();
    expect(store.rows.size).toBe(1);
  });

  it("avviser sourceRecordId som ikke finnes (referanse-pre-sjekk)", async () => {
    const { repo, store } = setup(sourceRecordMissing);
    await expect(repo.save(snapshotInput(SNAP_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("avviser fixture-ID under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(repo.save(snapshotInput("src-snap-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("avviser ikke-UUID sourceRecordId under produksjonspolicy, før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(snapshotInput(SNAP_UUID, { sourceRecordId: "src-rec-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("tillater fixture-ID-er (inkl. sourceRecordId) under fixture-policy", async () => {
    const { repo, store } = setup(sourceRecordExists, "fixture");
    const saved = await repo.save(snapshotInput("src-snap-1", { sourceRecordId: "src-rec-1" }));
    expect(saved.id).toBe("src-snap-1");
    expect(store.rows.size).toBe(1);
  });
});

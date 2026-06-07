import { describe, expect, it } from "vitest";
import { SourceMetadata } from "@etisk-mat/domain";
import { SupabaseSourceSnapshotRepository } from "./sourceSnapshotRepository";
import {
  fromSourceSnapshotRow,
  toSourceSnapshotRow,
  type SourceSnapshotRow,
  type SourceSnapshotRowStore,
} from "./sourceSnapshotRow";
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

function snapshotInput(id: string): Record<string, unknown> {
  return {
    id,
    sourceRecordId: RECORD_UUID,
    sourceType: "database",
    title: "Eksempel-snapshot",
    retrievedAt: TS,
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
    const store = new FakeSnapshotStore();
    const repo = new SupabaseSourceSnapshotRepository(store, {
      context: { environment: "production" },
    });
    const saved = await repo.save(snapshotInput(SNAP_UUID));
    expect(saved.id).toBe(SNAP_UUID);
    expect(await repo.getById(SNAP_UUID)).toEqual(saved);
  });

  it("avviser fixture-ID under produksjonspolicy", async () => {
    const store = new FakeSnapshotStore();
    const repo = new SupabaseSourceSnapshotRepository(store, {
      context: { environment: "production" },
    });
    await expect(repo.save(snapshotInput("src-snap-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("avviser ikke-UUID sourceRecordId under produksjonspolicy, før DB", async () => {
    const store = new FakeSnapshotStore();
    const repo = new SupabaseSourceSnapshotRepository(store, {
      context: { environment: "production" },
    });
    const input = { ...snapshotInput(SNAP_UUID), sourceRecordId: "src-rec-1" };
    await expect(repo.save(input)).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("tillater fixture-ID-er (inkl. sourceRecordId) under fixture-policy", async () => {
    const store = new FakeSnapshotStore();
    const repo = new SupabaseSourceSnapshotRepository(store, {
      context: { environment: "fixture" },
    });
    const input = { ...snapshotInput("src-snap-1"), sourceRecordId: "src-rec-1" };
    const saved = await repo.save(input);
    expect(saved.id).toBe("src-snap-1");
    expect(store.rows.size).toBe(1);
  });
});

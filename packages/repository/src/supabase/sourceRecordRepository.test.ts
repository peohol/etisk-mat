import { describe, expect, it } from "vitest";
import { SourceRecord } from "@etisk-mat/domain";
import { SupabaseSourceRecordRepository } from "./sourceRecordRepository";
import {
  fromSourceRecordRow,
  toSourceRecordRow,
  type SourceRecordRow,
  type SourceRecordRowStore,
} from "./sourceRecordRow";
import {
  DuplicateEntityError,
  EntityNotFoundError,
  RepositoryError,
  RepositoryValidationError,
} from "../errors";

const UUID = "550e8400-e29b-41d4-a716-446655440000";
const TS = "2026-06-07T00:00:00.000Z";

/** In-memory fake av rad-porten – lar oss teste repository-logikken uten Supabase. */
class FakeStore implements SourceRecordRowStore {
  readonly rows = new Map<string, SourceRecordRow>();
  selectByIdCalls = 0;
  deleteByIdCalls = 0;

  async insert(row: SourceRecordRow): Promise<void> {
    if (this.rows.has(row.id)) {
      throw new DuplicateEntityError("SourceRecord", row.id);
    }
    this.rows.set(row.id, row);
  }

  async upsert(row: SourceRecordRow): Promise<void> {
    this.rows.set(row.id, row);
  }

  async selectById(id: string): Promise<SourceRecordRow | null> {
    this.selectByIdCalls += 1;
    return this.rows.get(id) ?? null;
  }

  async selectAll(): Promise<SourceRecordRow[]> {
    return [...this.rows.values()];
  }

  async deleteById(id: string): Promise<boolean> {
    this.deleteByIdCalls += 1;
    return this.rows.delete(id);
  }
}

function approvedInput(id: string): Record<string, unknown> {
  return {
    id,
    title: "Eksempelkilde",
    sourceType: "database",
    license: "NLOD",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    approvalStatus: "approved",
    createdAt: TS,
    updatedAt: TS,
  };
}

describe("toSourceRecordRow / fromSourceRecordRow", () => {
  it("ruller fram og tilbake uten tap (round-trip)", () => {
    const record = SourceRecord.parse(approvedInput(UUID));
    const row = toSourceRecordRow(record);
    expect(row.source_type).toBe("database");
    expect(row.approval_status).toBe("approved");
    expect(row.publisher).toBeNull();
    expect(fromSourceRecordRow(row)).toEqual(record);
  });
});

describe("SupabaseSourceRecordRepository (fake store)", () => {
  it("lagrer en gyldig SourceRecord med UUID og leser den tilbake som domenetype", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    const saved = await repo.save(approvedInput(UUID));
    expect(saved.id).toBe(UUID);
    const loaded = await repo.getById(UUID);
    expect(loaded.approvalStatus).toBe("approved");
    expect(loaded).toEqual(saved);
  });

  it("avviser fixture-ID under produksjonspolicy, før DB", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    await expect(repo.save(approvedInput("src-rec-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("godtar fixture-ID under fixture-policy", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "fixture" },
    });
    const saved = await repo.save(approvedInput("src-rec-1"));
    expect(saved.id).toBe("src-rec-1");
    expect(store.rows.size).toBe(1);
  });

  it("avviser approved uten lisens/dimensjon (Zod) før DB", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    const invalid = { ...approvedInput(UUID), license: undefined, allowedForDimensions: [] };
    await expect(repo.save(invalid)).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.rows.size).toBe(0);
  });

  it("getById kaster EntityNotFoundError for ukjent id", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    await expect(repo.getById(UUID)).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it("hindrer duplikat save", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    await repo.save(approvedInput(UUID));
    await expect(repo.save(approvedInput(UUID))).rejects.toBeInstanceOf(DuplicateEntityError);
  });
});

describe("SupabaseSourceRecordRepository – ugyldig id i lesing/sletting", () => {
  it("findById returnerer null for ikke-UUID under produksjonspolicy, uten DB-kall", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    expect(await repo.findById("src-rec-1")).toBeNull();
    expect(store.selectByIdCalls).toBe(0);
  });

  it("getById kaster EntityNotFoundError for ikke-UUID, uten DB-kall", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    await expect(repo.getById("src-rec-1")).rejects.toBeInstanceOf(EntityNotFoundError);
    expect(store.selectByIdCalls).toBe(0);
  });

  it("delete kaster EntityNotFoundError for ikke-UUID, uten DB-kall", async () => {
    const store = new FakeStore();
    const repo = new SupabaseSourceRecordRepository(store, {
      context: { environment: "production" },
    });
    await expect(repo.delete("src-rec-1")).rejects.toBeInstanceOf(EntityNotFoundError);
    expect(store.deleteByIdCalls).toBe(0);
  });
});

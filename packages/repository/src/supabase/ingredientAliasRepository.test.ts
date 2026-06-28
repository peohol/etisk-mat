import { describe, expect, it } from "vitest";
import { IngredientAlias, SourceMetadata } from "@etisk-mat/domain";
import { SupabaseIngredientAliasRepository } from "./ingredientAliasRepository";
import {
  fromIngredientAliasRow,
  toIngredientAliasRow,
  type IngredientAliasRow,
  type IngredientAliasRowStore,
} from "./ingredientAliasRow";
import {
  toSourceSnapshotRow,
  type SourceSnapshotRow,
  type SourceSnapshotRowStore,
} from "./sourceSnapshotRow";
import { RepositoryError } from "../errors";

const ALIAS_UUID = "66666666-6666-4666-8666-666666666666";
const ING_UUID = "44444444-4444-4444-8444-444444444444";
const SNAP_UUID = "11111111-1111-4111-8111-111111111111";
const RECORD_UUID = "22222222-2222-4222-8222-222222222222";
const TS = "2026-06-07T00:00:00.000Z";

class FakeAliasStore implements IngredientAliasRowStore {
  readonly rows = new Map<string, IngredientAliasRow>();
  selectByIngredientIdCalls = 0;
  async insert(row: IngredientAliasRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async upsert(row: IngredientAliasRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<IngredientAliasRow | null> {
    return this.rows.get(id) ?? null;
  }
  async selectAll(): Promise<IngredientAliasRow[]> {
    return [...this.rows.values()];
  }
  async selectByIngredientId(ingredientId: string): Promise<IngredientAliasRow[]> {
    this.selectByIngredientIdCalls += 1;
    return [...this.rows.values()].filter((row) => row.ingredient_id === ingredientId);
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

class FakeSnapshotStore implements SourceSnapshotRowStore {
  readonly rows = new Map<string, SourceSnapshotRow>();
  async insert(row: SourceSnapshotRow): Promise<void> {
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

function sourceInput(): Record<string, unknown> {
  return {
    id: SNAP_UUID,
    sourceRecordId: RECORD_UUID,
    sourceType: "database",
    title: "Eksempel-snapshot",
    retrievedAt: TS,
  };
}

function aliasInput(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    ingredientId: ING_UUID,
    alias: "Havreflak",
    locale: "nb-NO",
    ...overrides,
  };
}

function setup(environment: "production" | "fixture" = "production") {
  const store = new FakeAliasStore();
  const snapshots = new FakeSnapshotStore();
  snapshots.rows.set(SNAP_UUID, toSourceSnapshotRow(SourceMetadata.parse(sourceInput())));
  const repo = new SupabaseIngredientAliasRepository(store, snapshots, {
    context: { environment },
  });
  return { store, snapshots, repo };
}

describe("toIngredientAliasRow / fromIngredientAliasRow", () => {
  it("round-trip uten kilde", () => {
    const alias = IngredientAlias.parse(aliasInput(ALIAS_UUID));
    const row = toIngredientAliasRow(alias);
    expect(row.source_snapshot_id).toBeNull();
    expect(fromIngredientAliasRow(row)).toEqual(alias);
  });

  it("round-trip med kilde", () => {
    const source = SourceMetadata.parse(sourceInput());
    const alias = IngredientAlias.parse(aliasInput(ALIAS_UUID, { source: sourceInput() }));
    const row = toIngredientAliasRow(alias);
    expect(row.source_snapshot_id).toBe(SNAP_UUID);
    expect(fromIngredientAliasRow(row, source)).toEqual(alias);
  });
});

describe("SupabaseIngredientAliasRepository (fakes)", () => {
  it("lagrer alias uten kilde og leser tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(aliasInput(ALIAS_UUID));
    expect(await repo.getById(ALIAS_UUID)).toEqual(saved);
  });

  it("lagrer alias med kilde og rekonstruerer kilden ved lesing", async () => {
    const { repo } = setup();
    const saved = await repo.save(aliasInput(ALIAS_UUID, { source: sourceInput() }));
    const loaded = await repo.getById(ALIAS_UUID);
    expect(loaded.source?.id).toBe(SNAP_UUID);
    expect(loaded).toEqual(saved);
  });

  it("avviser fixture-ID under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(repo.save(aliasInput("alias-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("avviser ikke-UUID ingredientId under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(aliasInput(ALIAS_UUID, { ingredientId: "ing-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });

  it("lister alias for én ingrediens", async () => {
    const { repo } = setup();
    await repo.save(aliasInput(ALIAS_UUID));
    const list = await repo.listByIngredient(ING_UUID);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(ALIAS_UUID);
  });

  it("listByIngredient gir tom liste for ikke-UUID under produksjonspolicy, uten DB-kall", async () => {
    const { repo, store } = setup();
    expect(await repo.listByIngredient("ing-1")).toEqual([]);
    expect(store.selectByIngredientIdCalls).toBe(0);
  });

  it("avviser alias med kilde-snapshot som ikke finnes (referanse-pre-sjekk)", async () => {
    const { repo, store } = setup();
    const missingSource = {
      id: "99999999-9999-4999-8999-999999999999",
      sourceType: "database",
      title: "Ukjent snapshot",
      retrievedAt: TS,
    };
    await expect(
      repo.save(aliasInput(ALIAS_UUID, { source: missingSource })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.rows.size).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { RepositoryValidationError } from "../errors";
import { SupabaseIngredientGapHintRepository } from "./ingredientGapHintRepository";
import type {
  IngredientGapHintRow,
  IngredientGapHintRowStore,
} from "./ingredientGapHintRow";

interface FakeStore extends IngredientGapHintRowStore {
  upsertCalls: unknown[];
  deleteCalls: { ingredientId: string; dimension: string }[];
  setStored(rows: IngredientGapHintRow[]): void;
}

function makeStore(): FakeStore {
  const upsertCalls: unknown[] = [];
  const deleteCalls: { ingredientId: string; dimension: string }[] = [];
  let stored: IngredientGapHintRow[] = [];
  return {
    upsertCalls,
    deleteCalls,
    setStored(rows) {
      stored = rows;
    },
    async upsertHint(hint) {
      upsertCalls.push(hint);
    },
    async deleteHint(ingredientId, dimension) {
      deleteCalls.push({ ingredientId, dimension });
    },
    async selectAll() {
      return stored;
    },
  };
}

const repo = (store: IngredientGapHintRowStore) => new SupabaseIngredientGapHintRepository(store);

const hint = {
  ingredientId: "ing-mvt-egg",
  dimension: "environment" as const,
  comment: "Prøv Agri-footprint.",
  submittedBy: "admin@example.com",
};

describe("SupabaseIngredientGapHintRepository", () => {
  it("validerer og lagrer en hint", async () => {
    const store = makeStore();
    const result = await repo(store).upsert(hint);
    expect(result.dimension).toBe("environment");
    expect(store.upsertCalls).toHaveLength(1);
  });

  it("avviser en submitted hint uten innhold", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({ ingredientId: "ing-mvt-egg", dimension: "price" }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("avviser ikke-http kilde-lenke", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({ ...hint, sourceUrl: "ftp://x/y" }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("sletter en hint", async () => {
    const store = makeStore();
    await repo(store).delete("ing-mvt-egg", "welfare");
    expect(store.deleteCalls).toEqual([{ ingredientId: "ing-mvt-egg", dimension: "welfare" }]);
  });

  it("lister lagrede hint, validert", async () => {
    const store = makeStore();
    store.setStored([
      {
        ingredient_id: "ing-mvt-egg",
        dimension: "welfare",
        comment: null,
        source_url: "https://example.com/x",
        status: "submitted",
        submitted_by: null,
        created_at: "2026-07-01T10:00:00.000Z",
        updated_at: "2026-07-01T11:00:00.000Z",
      },
    ]);
    const list = await repo(store).list();
    expect(list).toHaveLength(1);
    expect(list[0]?.sourceUrl).toBe("https://example.com/x");
    expect(list[0]?.comment).toBeUndefined();
  });
});

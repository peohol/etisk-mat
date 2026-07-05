import { describe, expect, it } from "vitest";
import { RepositoryValidationError } from "../errors";
import { SupabaseIngredientDisplayOverrideRepository } from "./ingredientDisplayOverrideRepository";
import type {
  IngredientDisplayOverrideRow,
  IngredientDisplayOverrideRowStore,
} from "./ingredientDisplayOverrideRow";

interface FakeStore extends IngredientDisplayOverrideRowStore {
  upsertCalls: unknown[];
  deleteCalls: string[];
  setStored(rows: IngredientDisplayOverrideRow[]): void;
}

function makeStore(): FakeStore {
  const upsertCalls: unknown[] = [];
  const deleteCalls: string[] = [];
  let stored: IngredientDisplayOverrideRow[] = [];
  return {
    upsertCalls,
    deleteCalls,
    setStored(rows) {
      stored = rows;
    },
    async upsertDisplayOverride(override) {
      upsertCalls.push(override);
    },
    async deleteDisplayOverride(ingredientId) {
      deleteCalls.push(ingredientId);
    },
    async selectAll() {
      return stored;
    },
  };
}

const repo = (store: IngredientDisplayOverrideRowStore) =>
  new SupabaseIngredientDisplayOverrideRepository(store);

describe("SupabaseIngredientDisplayOverrideRepository", () => {
  it("validerer og lagrer et overlegg (navn + kategori)", async () => {
    const store = makeStore();
    const result = await repo(store).upsert({
      ingredientId: "ing-mvt-melk",
      displayName: "Lettmelk",
      category: "meieri",
    });
    expect(result.ingredientId).toBe("ing-mvt-melk");
    expect(result.displayName).toBe("Lettmelk");
    expect(result.category).toBe("meieri");
    expect(store.upsertCalls).toHaveLength(1);
  });

  it("avviser et tomt overlegg (verken navn eller kategori)", async () => {
    const store = makeStore();
    await expect(repo(store).upsert({ ingredientId: "ing-mvt-melk" })).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("avviser en ukjent kategori (domeneskjema)", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({ ingredientId: "ing-mvt-melk", category: "drikke" }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("sletter et overlegg via store", async () => {
    const store = makeStore();
    await repo(store).delete("ing-mvt-melk");
    expect(store.deleteCalls).toEqual(["ing-mvt-melk"]);
  });

  it("leser og mapper lagrede rader (nullbare felter utelates)", async () => {
    const store = makeStore();
    store.setStored([
      {
        ingredient_id: "ing-mvt-gulrot",
        display_name: null,
        category: "grønnsak",
        created_at: "2026-07-05T00:00:00Z",
        updated_at: "2026-07-05T00:00:00Z",
      },
    ]);
    const overrides = await repo(store).list();
    expect(overrides).toHaveLength(1);
    expect(overrides[0]?.ingredientId).toBe("ing-mvt-gulrot");
    expect(overrides[0]?.category).toBe("grønnsak");
    // display_name null → utelatt i domeneobjektet.
    expect(overrides[0]?.displayName).toBeUndefined();
  });
});

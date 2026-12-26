import { describe, expect, it } from "vitest";
import { RepositoryError, RepositoryValidationError } from "../errors";
import { SupabaseIngredientDataBorrowRepository } from "./ingredientDataBorrowRepository";
import type {
  IngredientDataBorrowRow,
  IngredientDataBorrowRowStore,
} from "./ingredientDataBorrowRow";

interface FakeStore extends IngredientDataBorrowRowStore {
  upsertCalls: unknown[];
  deleteCalls: string[];
  setStored(rows: IngredientDataBorrowRow[]): void;
}

function makeStore(): FakeStore {
  const upsertCalls: unknown[] = [];
  const deleteCalls: string[] = [];
  let stored: IngredientDataBorrowRow[] = [];
  return {
    upsertCalls,
    deleteCalls,
    setStored(rows) {
      stored = rows;
    },
    async upsertBorrow(borrow) {
      upsertCalls.push(borrow);
    },
    async deleteBorrow(ingredientId) {
      deleteCalls.push(ingredientId);
    },
    async selectAll() {
      return stored;
    },
  };
}

const repo = (store: IngredientDataBorrowRowStore) =>
  new SupabaseIngredientDataBorrowRepository(store);

// Korpus-id-ene som utlånerne må finnes blant (sporbarhet).
const CORPUS = new Set(["ing-mvt-sitronsaft", "ing-mvt-chilipulver"]);

const borrow = {
  ingredientId: "ing-limesaft",
  nutritionFromId: "ing-mvt-sitronsaft",
  densityFromId: "ing-mvt-sitronsaft",
  rationale: "Limesaft mangler egen oppføring; sitronsaft er nær identisk.",
};

describe("SupabaseIngredientDataBorrowRepository", () => {
  it("validerer og lagrer et lån når utlåneren finnes i korpuset", async () => {
    const store = makeStore();
    const result = await repo(store).upsert(borrow, CORPUS);
    expect(result.ingredientId).toBe("ing-limesaft");
    expect(store.upsertCalls).toHaveLength(1);
  });

  it("avviser lån der utlåneren ikke finnes i korpuset (sporbarhet)", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({ ...borrow, nutritionFromId: "ing-ukjent" }, CORPUS),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("avviser lån uten noen utlåner (domeneskjema)", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({ ingredientId: "ing-limesaft", rationale: "mangler utlåner" }, CORPUS),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("avviser selv-lån (domeneskjema)", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert(
        {
          ingredientId: "ing-mvt-sitronsaft",
          nutritionFromId: "ing-mvt-sitronsaft",
          rationale: "x",
        },
        CORPUS,
      ),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("tillater lån med kun tetthet (én utlåner holder)", async () => {
    const store = makeStore();
    const result = await repo(store).upsert(
      {
        ingredientId: "ing-limesaft",
        densityFromId: "ing-mvt-sitronsaft",
        rationale: "kun tetthet",
      },
      CORPUS,
    );
    expect(result.nutritionFromId).toBeUndefined();
    expect(result.densityFromId).toBe("ing-mvt-sitronsaft");
    expect(store.upsertCalls).toHaveLength(1);
  });

  it("sletter et lån via store", async () => {
    const store = makeStore();
    await repo(store).delete("ing-limesaft");
    expect(store.deleteCalls).toEqual(["ing-limesaft"]);
  });

  it("leser og mapper lagrede rader til IngredientDataBorrow", async () => {
    const store = makeStore();
    store.setStored([
      {
        ingredient_id: "ing-kajennepepper",
        nutrition_from_id: "ing-mvt-chilipulver",
        density_from_id: null,
        nutrition_match: "same_food",
        rationale: "Kajennepepper låner næring fra chilipulver.",
        created_at: "2026-06-29T00:00:00Z",
        updated_at: "2026-06-29T00:00:00Z",
      },
    ]);
    const borrows = await repo(store).list();
    expect(borrows).toHaveLength(1);
    expect(borrows[0]?.ingredientId).toBe("ing-kajennepepper");
    expect(borrows[0]?.nutritionFromId).toBe("ing-mvt-chilipulver");
    expect(borrows[0]?.nutritionMatch).toBe("same_food");
    // density_from_id null → utelatt (ikke satt) i domeneobjektet.
    expect(borrows[0]?.densityFromId).toBeUndefined();
  });
});

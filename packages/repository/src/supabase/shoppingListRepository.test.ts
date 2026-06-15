import { describe, expect, it } from "vitest";
import { SupabaseShoppingListRepository } from "./shoppingListRepository";
import { type ShoppingListRow, type ShoppingListRowStore } from "./shoppingListRow";
import { RepositoryError } from "../errors";

const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TS = "2026-06-15T00:00:00.000Z";
const OPTS = { context: { environment: "production" as const } };

class FakeStore implements ShoppingListRowStore {
  readonly rows = new Map<string, ShoppingListRow>();
  async upsert(row: ShoppingListRow): Promise<void> {
    this.rows.set(row.user_id, row);
  }
  async selectByUser(userId: string): Promise<ShoppingListRow | null> {
    return this.rows.get(userId) ?? null;
  }
  async deleteByUser(userId: string): Promise<boolean> {
    return this.rows.delete(userId);
  }
}

function listInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { userId: USER, updatedAt: TS, ...overrides };
}

describe("SupabaseShoppingListRepository", () => {
  it("lagrer og henter en handleliste (med standardverdier)", async () => {
    const repo = new SupabaseShoppingListRepository(new FakeStore(), OPTS);
    const saved = await repo.saveForUser(listInput());
    expect(saved.plannedRecipes).toEqual([]);
    expect(saved.checkedIngredientIds).toEqual([]);
    const fetched = await repo.getForUser(USER);
    expect(fetched?.userId).toBe(USER);
  });

  it("upsert erstatter brukerens handleliste (én rad per bruker)", async () => {
    const store = new FakeStore();
    const repo = new SupabaseShoppingListRepository(store, OPTS);
    await repo.saveForUser(
      listInput({
        plannedRecipes: [{ recipeId: "recipe-a", missingIngredientIds: ["ing-1"], addedAt: TS }],
      }),
    );
    await repo.saveForUser(
      listInput({
        plannedRecipes: [
          { recipeId: "recipe-a", missingIngredientIds: ["ing-1"], addedAt: TS },
          { recipeId: "recipe-b", missingIngredientIds: ["ing-2"], addedAt: TS },
        ],
        checkedIngredientIds: ["ing-1"],
      }),
    );
    expect(store.rows.size).toBe(1);
    const fetched = await repo.getForUser(USER);
    expect(fetched?.plannedRecipes).toHaveLength(2);
    expect(fetched?.checkedIngredientIds).toEqual(["ing-1"]);
  });

  it("håndhever UUID-policy på userId i produksjon", async () => {
    const repo = new SupabaseShoppingListRepository(new FakeStore(), OPTS);
    await expect(repo.saveForUser(listInput({ userId: "ikke-uuid" }))).rejects.toBeInstanceOf(
      RepositoryError,
    );
  });

  it("getForUser returnerer null når ingen finnes", async () => {
    const repo = new SupabaseShoppingListRepository(new FakeStore(), OPTS);
    expect(await repo.getForUser(USER)).toBeNull();
  });

  it("deleteForUser fjerner raden", async () => {
    const store = new FakeStore();
    const repo = new SupabaseShoppingListRepository(store, OPTS);
    await repo.saveForUser(listInput());
    expect(await repo.deleteForUser(USER)).toBe(true);
    expect(store.rows.size).toBe(0);
  });
});

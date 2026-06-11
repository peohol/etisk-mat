import { describe, expect, it } from "vitest";
import { SupabaseUserPreferencesRepository } from "./userPreferencesRepository";
import { type UserPreferencesRow, type UserPreferencesRowStore } from "./userPreferencesRow";
import { RepositoryError } from "../errors";

const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TS = "2026-06-11T00:00:00.000Z";
const OPTS = { context: { environment: "production" as const } };

class FakeStore implements UserPreferencesRowStore {
  readonly rows = new Map<string, UserPreferencesRow>();
  async upsert(row: UserPreferencesRow): Promise<void> {
    this.rows.set(row.user_id, row);
  }
  async selectByUser(userId: string): Promise<UserPreferencesRow | null> {
    return this.rows.get(userId) ?? null;
  }
  async deleteByUser(userId: string): Promise<boolean> {
    return this.rows.delete(userId);
  }
}

function prefsInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { userId: USER, updatedAt: TS, ...overrides };
}

describe("SupabaseUserPreferencesRepository", () => {
  it("lagrer og henter preferanser for en bruker (med standardverdier)", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    const saved = await repo.saveForUser(prefsInput());
    expect(saved.recipeFilters.sort).toBe("relevance");
    const fetched = await repo.getForUser(USER);
    expect(fetched?.userId).toBe(USER);
  });

  it("upsert erstatter brukerens preferanser (én rad per bruker)", async () => {
    const store = new FakeStore();
    const repo = new SupabaseUserPreferencesRepository(store, OPTS);
    await repo.saveForUser(prefsInput({ recipeFilters: { minHealth: 50 } }));
    await repo.saveForUser(prefsInput({ recipeFilters: { minHealth: 70 } }));
    expect(store.rows.size).toBe(1);
    const fetched = await repo.getForUser(USER);
    expect(fetched?.recipeFilters.minHealth).toBe(70);
  });

  it("tar imot ingrediens-preferanser (utelat/erstatt)", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    const saved = await repo.saveForUser(
      prefsInput({
        ingredients: {
          excludedCategories: ["kjøtt"],
          substitutions: [{ fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] }],
        },
      }),
    );
    expect(saved.ingredients.excludedCategories).toEqual(["kjøtt"]);
  });

  it("håndhever UUID-policy på userId i produksjon", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    await expect(repo.saveForUser(prefsInput({ userId: "ikke-uuid" }))).rejects.toBeInstanceOf(
      RepositoryError,
    );
  });

  it("getForUser returnerer null når ingen finnes", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    expect(await repo.getForUser(USER)).toBeNull();
  });
});

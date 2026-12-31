import { describe, expect, it } from "vitest";
import { SupabaseUserPreferencesRepository } from "./userPreferencesRepository";
import { type UserPreferencesRow, type UserPreferencesRowStore } from "./userPreferencesRow";
import { RepositoryError } from "../errors";

const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TS = "2026-06-11T00:00:00.000Z";
const OPTS = { context: { environment: "production" as const } };

class FakeStore implements UserPreferencesRowStore {
  readonly rows = new Map<string, UserPreferencesRow>();
  async insert(row: UserPreferencesRow): Promise<boolean> {
    if (this.rows.has(row.user_id)) return false;
    this.rows.set(row.user_id, row);
    return true;
  }
  async replace(row: UserPreferencesRow, expectedUpdatedAt: string): Promise<boolean> {
    if (this.rows.get(row.user_id)?.updated_at !== expectedUpdatedAt) return false;
    this.rows.set(row.user_id, row);
    return true;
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
  it("leser en konto lagret med en sortering som er tatt ut, og lagrer den nye", async () => {
    const store = new FakeStore();
    const repo = new SupabaseUserPreferencesRepository(store, OPTS);
    await repo.updateForUser(USER, () => prefsInput());
    const row = store.rows.get(USER)!;
    store.rows.set(USER, {
      ...row,
      recipe_filters: { ...row.recipe_filters, sort: "ratio-ethics" as never, minHealth: 40 },
    });
    expect((await repo.getForUser(USER))?.recipeFilters).toMatchObject({
      sort: "value-for-money",
      minHealth: 40,
    });
    await repo.updateForUser(USER, (current) => ({ ...current!, updatedAt: TS }));
    expect(store.rows.get(USER)?.recipe_filters.sort).toBe("value-for-money");
  });

  it("lagrer og henter preferanser for en bruker (med standardverdier)", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    const saved = await repo.updateForUser(USER, () => prefsInput());
    expect(saved.recipeFilters.sort).toBe("relevance");
    const fetched = await repo.getForUser(USER);
    expect(fetched?.userId).toBe(USER);
  });

  it("en ny lagring erstatter brukerens preferanser (én rad per bruker)", async () => {
    const store = new FakeStore();
    const repo = new SupabaseUserPreferencesRepository(store, OPTS);
    await repo.updateForUser(USER, () => prefsInput({ recipeFilters: { minHealth: 50 } }));
    await repo.updateForUser(USER, () => prefsInput({ recipeFilters: { minHealth: 70 } }));
    expect(store.rows.size).toBe(1);
    const fetched = await repo.getForUser(USER);
    expect(fetched?.recipeFilters.minHealth).toBe(70);
  });

  it("tar imot ingrediens-preferanser (utelat/erstatt)", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    const saved = await repo.updateForUser(USER, () =>
      prefsInput({
        ingredients: {
          excludedCategories: ["kjøtt"],
          substitutions: [{ fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] }],
        },
      }),
    );
    expect(saved.ingredients.excludedCategories).toEqual(["kjøtt"]);
  });

  it("bygger på en lagring som kom imellom, i stedet for å skrive over den", async () => {
    const store = new FakeStore();
    const repo = new SupabaseUserPreferencesRepository(store, OPTS);
    const avoid = (allergen: string, second: number, meanwhile?: () => Promise<unknown>) =>
      repo.updateForUser(USER, (current) => {
        void meanwhile?.();
        meanwhile = undefined;
        return prefsInput({
          ingredients: {
            excludedAllergens: [...(current?.ingredients.excludedAllergens ?? []), allergen],
          },
          updatedAt: `2026-06-11T00:00:0${second}.000Z`,
        });
      });
    // Den andre lagringen skriver direkte mens den første regner ut sin endring.
    await avoid("egg", 1);
    await avoid("melk", 3, async () => {
      const row = store.rows.get(USER)!;
      store.rows.set(USER, {
        ...row,
        ingredient_preferences: {
          ...row.ingredient_preferences,
          excludedAllergens: ["egg", "soya"],
        },
        updated_at: "2026-06-11T00:00:02.000Z",
      });
    });
    expect((await repo.getForUser(USER))?.ingredients.excludedAllergens).toEqual([
      "egg",
      "soya",
      "melk",
    ]);
  });

  it("husker når hvert valg ble endret, og leser rader fra før det fantes", async () => {
    const store = new FakeStore();
    const repo = new SupabaseUserPreferencesRepository(store, OPTS);
    const ingredientChanges = { "allergen:melk": { at: TS, device: "pc", seq: 1 } };
    await repo.updateForUser(USER, () => prefsInput({ ingredientChanges }));
    expect((await repo.getForUser(USER))?.ingredientChanges).toEqual(ingredientChanges);
    delete store.rows.get(USER)!.ingredient_preferences.changes;
    expect((await repo.getForUser(USER))?.ingredientChanges).toEqual({});
  });

  it("håndhever UUID-policy på userId i produksjon", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    await expect(repo.updateForUser("ikke-uuid", () => prefsInput())).rejects.toBeInstanceOf(
      RepositoryError,
    );
  });

  it("getForUser returnerer null når ingen finnes", async () => {
    const repo = new SupabaseUserPreferencesRepository(new FakeStore(), OPTS);
    expect(await repo.getForUser(USER)).toBeNull();
  });
});

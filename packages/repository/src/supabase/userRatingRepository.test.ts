import { describe, expect, it } from "vitest";
import { SupabaseUserRatingRepository } from "./userRatingRepository";
import {
  fromUserRatingRow,
  toUserRatingRow,
  type UserRatingRow,
  type UserRatingRowStore,
} from "./userRatingRow";
import { DuplicateEntityError, EntityNotFoundError, RepositoryError } from "../errors";

const RECIPE_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_A = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_B = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TS = "2026-06-11T00:00:00.000Z";
const TS2 = "2026-06-11T01:00:00.000Z";

/** Fake store som speiler DB-semantikken: PK på id + UNIQUE(user_id, recipe_id). */
class FakeUserRatingStore implements UserRatingRowStore {
  readonly rows = new Map<string, UserRatingRow>();
  private key(row: UserRatingRow): string {
    return `${row.user_id}/${row.recipe_id}`;
  }
  async insert(row: UserRatingRow): Promise<void> {
    for (const existing of this.rows.values()) {
      if (this.key(existing) === this.key(row)) {
        throw new DuplicateEntityError("UserRating", this.key(row));
      }
    }
    this.rows.set(row.id, row);
  }
  async upsertByUserRecipe(row: UserRatingRow): Promise<void> {
    for (const [id, existing] of this.rows) {
      if (this.key(existing) === this.key(row)) this.rows.delete(id);
    }
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<UserRatingRow | null> {
    return this.rows.get(id) ?? null;
  }
  async selectByRecipe(recipeId: string): Promise<UserRatingRow[]> {
    return [...this.rows.values()].filter((r) => r.recipe_id === recipeId);
  }
  async selectByRecipes(recipeIds: string[]): Promise<UserRatingRow[]> {
    const set = new Set(recipeIds);
    return [...this.rows.values()].filter((r) => set.has(r.recipe_id));
  }
  async selectByUser(userId: string): Promise<UserRatingRow[]> {
    return [...this.rows.values()].filter((r) => r.user_id === userId);
  }
  async selectAll(): Promise<UserRatingRow[]> {
    return [...this.rows.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
  async deleteByUserRecipe(userId: string, recipeId: string): Promise<boolean> {
    let deleted = false;
    for (const [id, existing] of this.rows) {
      if (existing.user_id === userId && existing.recipe_id === recipeId) {
        this.rows.delete(id);
        deleted = true;
      }
    }
    return deleted;
  }
}

function ratingInput(
  id: string,
  userId: string,
  stars: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    recipeId: RECIPE_UUID,
    userId,
    stars,
    createdAt: TS,
    updatedAt: TS,
    isExampleData: false,
    ...overrides,
  };
}

const FIXTURE_OPTS = { context: { environment: "production" as const } };
const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

describe("SupabaseUserRatingRepository", () => {
  it("lagrer og henter en gyldig vurdering", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    const saved = await repo.save(ratingInput(ID1, USER_A, 4));
    expect(saved.stars).toBe(4);
    const fetched = await repo.getById(ID1);
    expect(fetched.userId).toBe(USER_A);
  });

  it("save avviser duplikat (samme bruker + oppskrift)", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    await repo.save(ratingInput(ID1, USER_A, 4));
    await expect(repo.save(ratingInput(ID2, USER_A, 2))).rejects.toBeInstanceOf(
      DuplicateEntityError,
    );
  });

  it("upsert ERSTATTER brukerens forrige stemme (én per bruker per oppskrift)", async () => {
    const store = new FakeUserRatingStore();
    const repo = new SupabaseUserRatingRepository(store, FIXTURE_OPTS);
    await repo.save(ratingInput(ID1, USER_A, 4));
    await repo.upsert(ratingInput(ID2, USER_A, 1, { updatedAt: TS2 }));
    const all = await repo.listForRecipe(RECIPE_UUID);
    expect(all).toHaveLength(1);
    expect(all[0]!.stars).toBe(1);
  });

  it("aggregerer brukerstatistikk per oppskrift (én stemme per bruker)", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    await repo.save(ratingInput(ID1, USER_A, 5));
    await repo.save(ratingInput(ID2, USER_B, 3));
    const stats = await repo.statsForRecipe(RECIPE_UUID);
    expect(stats.count).toBe(2);
    expect(stats.average).toBeCloseTo(4, 5);
    const histogram = await repo.aggregateForRecipe(RECIPE_UUID);
    expect(histogram.distribution).toEqual([0, 0, 1, 0, 1]);
  });

  it("listForRecipes henter vurderinger for flere oppskrifter i ett kall", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    const OTHER_RECIPE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    await repo.save(ratingInput(ID1, USER_A, 5));
    await repo.save(ratingInput(ID2, USER_B, 3, { recipeId: OTHER_RECIPE }));
    const all = await repo.listForRecipes([RECIPE_UUID, OTHER_RECIPE]);
    expect(all).toHaveLength(2);
    const byRecipe = new Set(all.map((r) => r.recipeId));
    expect(byRecipe).toEqual(new Set([RECIPE_UUID, OTHER_RECIPE]));
    // Ukjent oppskrift uten stemmer gir ingen rader; tom liste gir tom liste.
    expect(await repo.listForRecipes([])).toHaveLength(0);
  });

  it("listForUser henter kun den aktuelle brukerens egne vurderinger", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    const OTHER_RECIPE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    await repo.save(ratingInput(ID1, USER_A, 5));
    await repo.save(ratingInput(ID2, USER_A, 3, { recipeId: OTHER_RECIPE }));
    await repo.save(ratingInput("33333333-3333-4333-8333-333333333333", USER_B, 2));
    const mine = await repo.listForUser(USER_A);
    expect(mine).toHaveLength(2);
    expect(mine.every((rating) => rating.userId === USER_A)).toBe(true);
    expect(new Set(mine.map((rating) => rating.recipeId))).toEqual(
      new Set([RECIPE_UUID, OTHER_RECIPE]),
    );
    expect(await repo.listForUser("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee")).toHaveLength(0);
  });

  it("deleteByUserRecipe fjerner kun brukerens egen stemme på oppskriften", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    await repo.save(ratingInput(ID1, USER_A, 5));
    await repo.save(ratingInput(ID2, USER_B, 3));
    const removed = await repo.deleteByUserRecipe(USER_A, RECIPE_UUID);
    expect(removed).toBe(true);
    const remaining = await repo.listForRecipe(RECIPE_UUID);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.userId).toBe(USER_B);
  });

  it("deleteByUserRecipe returnerer false når brukeren ikke har en stemme", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    expect(await repo.deleteByUserRecipe(USER_A, RECIPE_UUID)).toBe(false);
  });

  it("deleteByUserRecipe håndhever UUID-policy i produksjon", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    await expect(repo.deleteByUserRecipe("ikke-uuid", RECIPE_UUID)).rejects.toBeInstanceOf(
      RepositoryError,
    );
  });

  it("avviser ugyldige stjerner (utenfor 1–5) via domeneskjemaet", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    await expect(repo.save(ratingInput(ID1, USER_A, 6))).rejects.toThrow();
  });

  it("håndhever UUID-policy på id/recipeId/userId i produksjon", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    await expect(repo.save(ratingInput("ikke-uuid", USER_A, 4))).rejects.toBeInstanceOf(
      RepositoryError,
    );
  });

  it("getById kaster EntityNotFoundError når den ikke finnes", async () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    await expect(repo.getById(ID1)).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it("row-mapping er en ren rundtur (UserRating ↔ rad)", () => {
    const repo = new SupabaseUserRatingRepository(new FakeUserRatingStore(), FIXTURE_OPTS);
    void repo;
    const row = toUserRatingRow({
      id: ID1,
      recipeId: RECIPE_UUID,
      userId: USER_A,
      stars: 4,
      createdAt: TS,
      updatedAt: TS,
      isExampleData: false,
    });
    expect(row.user_id).toBe(USER_A);
    const back = fromUserRatingRow(row);
    expect(back.userId).toBe(USER_A);
    expect(back.stars).toBe(4);
  });
});

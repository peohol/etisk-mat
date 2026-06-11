import { describe, expect, it } from "vitest";
import { SupabaseFavoriteRepository } from "./favoriteRepository";
import { type FavoriteRow, type FavoriteRowStore } from "./favoriteRow";
import { DuplicateEntityError, EntityNotFoundError, RepositoryError } from "../errors";

const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const RECIPE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TS = "2026-06-11T00:00:00.000Z";
const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const OPTS = { context: { environment: "production" as const } };

class FakeFavoriteStore implements FavoriteRowStore {
  readonly rows = new Map<string, FavoriteRow>();
  private key(r: FavoriteRow): string {
    return `${r.user_id}/${r.kind}/${r.subject_id}`;
  }
  async insert(row: FavoriteRow): Promise<void> {
    for (const e of this.rows.values()) {
      if (this.key(e) === this.key(row)) throw new DuplicateEntityError("Favorite", this.key(row));
    }
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<FavoriteRow | null> {
    return this.rows.get(id) ?? null;
  }
  async selectByUser(userId: string): Promise<FavoriteRow[]> {
    return [...this.rows.values()].filter((r) => r.user_id === userId);
  }
  async selectAll(): Promise<FavoriteRow[]> {
    return [...this.rows.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

function favInput(id: string, kind: "recipe" | "ingredient" = "recipe"): Record<string, unknown> {
  return { id, userId: USER, kind, subjectId: RECIPE, createdAt: TS };
}

describe("SupabaseFavoriteRepository", () => {
  it("lagrer og lister favoritter per bruker", async () => {
    const repo = new SupabaseFavoriteRepository(new FakeFavoriteStore(), OPTS);
    await repo.save(favInput(ID1, "recipe"));
    await repo.save(favInput(ID2, "ingredient"));
    const list = await repo.listForUser(USER);
    expect(list).toHaveLength(2);
  });

  it("avviser duplikat (samme bruker/type/subjekt)", async () => {
    const repo = new SupabaseFavoriteRepository(new FakeFavoriteStore(), OPTS);
    await repo.save(favInput(ID1, "recipe"));
    await expect(repo.save(favInput(ID2, "recipe"))).rejects.toBeInstanceOf(DuplicateEntityError);
  });

  it("avviser ugyldig type via domeneskjemaet", async () => {
    const repo = new SupabaseFavoriteRepository(new FakeFavoriteStore(), OPTS);
    await expect(repo.save({ ...favInput(ID1), kind: "annet" })).rejects.toThrow();
  });

  it("håndhever UUID-policy i produksjon", async () => {
    const repo = new SupabaseFavoriteRepository(new FakeFavoriteStore(), OPTS);
    await expect(repo.save({ ...favInput(ID1), userId: "ikke-uuid" })).rejects.toBeInstanceOf(
      RepositoryError,
    );
  });

  it("delete fjerner og kaster når ukjent", async () => {
    const repo = new SupabaseFavoriteRepository(new FakeFavoriteStore(), OPTS);
    await repo.save(favInput(ID1));
    await repo.delete(ID1);
    await expect(repo.getById(ID1)).rejects.toBeInstanceOf(EntityNotFoundError);
  });
});

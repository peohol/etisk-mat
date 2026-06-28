import { describe, expect, it } from "vitest";
import { SupabaseIngredientReviewDecisionRepository } from "./ingredientReviewDecisionRepository";
import type {
  IngredientReviewDecisionRow,
  IngredientReviewDecisionRowStore,
} from "./ingredientReviewDecisionRow";
import { EntityNotFoundError, RepositoryError, RepositoryValidationError } from "../errors";

const TS = "2026-06-13T00:00:00.000Z";
const UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Fake store som speiler DB-semantikken: PK på id + UNIQUE(ingredient_id) via upsert. */
class FakeStore implements IngredientReviewDecisionRowStore {
  readonly rows = new Map<string, IngredientReviewDecisionRow>(); // nøkkel: ingredient_id
  async upsertByIngredient(row: IngredientReviewDecisionRow): Promise<void> {
    this.rows.set(row.ingredient_id, row);
  }
  async selectById(id: string): Promise<IngredientReviewDecisionRow | null> {
    return [...this.rows.values()].find((r) => r.id === id) ?? null;
  }
  async selectByIngredient(ingredientId: string): Promise<IngredientReviewDecisionRow | null> {
    return this.rows.get(ingredientId) ?? null;
  }
  async selectAll(): Promise<IngredientReviewDecisionRow[]> {
    return [...this.rows.values()];
  }
  async deleteByIngredient(ingredientId: string): Promise<boolean> {
    return this.rows.delete(ingredientId);
  }
}

function repo(): { repo: SupabaseIngredientReviewDecisionRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseIngredientReviewDecisionRepository(store), store };
}

describe("SupabaseIngredientReviewDecisionRepository", () => {
  it("upsert validerer og lagrer en matched_existing-beslutning", async () => {
    const { repo: r } = repo();
    const saved = await r.upsert({
      id: UUID_A,
      ingredientId: "ing-vann",
      decision: "matched_existing",
      matchedIngredientId: "ing-mvt-melk",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(saved.decision).toBe("matched_existing");
    expect(await r.findByIngredient("ing-vann")).not.toBeNull();
  });

  it("upsert erstatter forrige beslutning for samme ingrediens (én per ingrediens)", async () => {
    const { repo: r, store } = repo();
    await r.upsert({
      id: UUID_A,
      ingredientId: "ing-vann",
      decision: "approved_new",
      createdAt: TS,
      updatedAt: TS,
    });
    await r.upsert({
      id: UUID_B,
      ingredientId: "ing-vann",
      decision: "rejected",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(store.rows.size).toBe(1);
    expect((await r.findByIngredient("ing-vann"))?.decision).toBe("rejected");
  });

  it("avviser ugyldig avgjørelse (matched_existing uten matchedIngredientId)", async () => {
    const { repo: r } = repo();
    await expect(
      r.upsert({
        id: UUID_A,
        ingredientId: "ing-vann",
        decision: "matched_existing",
        createdAt: TS,
        updatedAt: TS,
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("krever UUID på beslutningens id i produksjon", async () => {
    const { repo: r } = repo();
    await expect(
      r.upsert({
        id: "rev-1",
        ingredientId: "ing-vann",
        decision: "approved_new",
        createdAt: TS,
        updatedAt: TS,
      }),
    ).rejects.toBeInstanceOf(RepositoryError);
  });

  it("getById kaster når beslutningen ikke finnes", async () => {
    const { repo: r } = repo();
    await expect(r.getById(UUID_A)).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it("list + deleteByIngredient", async () => {
    const { repo: r } = repo();
    await r.upsert({
      id: UUID_A,
      ingredientId: "ing-lok",
      decision: "approved_new",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(await r.list()).toHaveLength(1);
    expect(await r.deleteByIngredient("ing-lok")).toBe(true);
    expect(await r.list()).toHaveLength(0);
  });
});

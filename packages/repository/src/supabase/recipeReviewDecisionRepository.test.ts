import { describe, expect, it } from "vitest";
import { SupabaseRecipeReviewDecisionRepository } from "./recipeReviewDecisionRepository";
import type {
  RecipeReviewDecisionRow,
  RecipeReviewDecisionRowStore,
} from "./recipeReviewDecisionRow";
import { EntityNotFoundError, RepositoryError, RepositoryValidationError } from "../errors";

const TS = "2026-06-15T00:00:00.000Z";
const UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Fake store som speiler DB-semantikken: PK på id + UNIQUE(candidate_id) via upsert. */
class FakeStore implements RecipeReviewDecisionRowStore {
  readonly rows = new Map<string, RecipeReviewDecisionRow>(); // nøkkel: candidate_id
  async upsertByCandidate(row: RecipeReviewDecisionRow): Promise<void> {
    this.rows.set(row.candidate_id, row);
  }
  async insertIfAbsent(row: RecipeReviewDecisionRow): Promise<boolean> {
    if (this.rows.has(row.candidate_id)) return false;
    this.rows.set(row.candidate_id, row);
    return true;
  }
  async replaceById(previousId: string, row: RecipeReviewDecisionRow): Promise<boolean> {
    if (this.rows.get(row.candidate_id)?.id !== previousId) return false;
    this.rows.set(row.candidate_id, row);
    return true;
  }
  async selectById(id: string): Promise<RecipeReviewDecisionRow | null> {
    return [...this.rows.values()].find((r) => r.id === id) ?? null;
  }
  async selectByCandidate(candidateId: string): Promise<RecipeReviewDecisionRow | null> {
    return this.rows.get(candidateId) ?? null;
  }
  async selectAll(): Promise<RecipeReviewDecisionRow[]> {
    return [...this.rows.values()];
  }
  async deleteByCandidate(candidateId: string): Promise<boolean> {
    return this.rows.delete(candidateId);
  }
}

function repo(): { repo: SupabaseRecipeReviewDecisionRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseRecipeReviewDecisionRepository(store), store };
}

describe("SupabaseRecipeReviewDecisionRepository", () => {
  it("upsert validerer og lagrer en approved-beslutning", async () => {
    const { repo: r } = repo();
    const saved = await r.upsert({
      id: UUID_A,
      candidateId: "cand-1",
      decision: "approved",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(saved.decision).toBe("approved");
    expect(await r.findByCandidate("cand-1")).not.toBeNull();
  });

  it("upsert erstatter forrige beslutning for samme kandidat (én per kandidat)", async () => {
    const { repo: r, store } = repo();
    await r.upsert({
      id: UUID_A,
      candidateId: "cand-1",
      decision: "approved",
      createdAt: TS,
      updatedAt: TS,
    });
    await r.upsert({
      id: UUID_B,
      candidateId: "cand-1",
      decision: "rejected",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(store.rows.size).toBe(1);
    expect((await r.findByCandidate("cand-1"))?.decision).toBe("rejected");
  });

  it("insertIfAbsent overskriver aldri en beslutning som finnes", async () => {
    const { repo: r } = repo();
    const base = { candidateId: "cand-1", createdAt: TS, updatedAt: TS };
    expect(await r.insertIfAbsent({ ...base, id: UUID_A, decision: "approved" })).toBe(true);
    expect(await r.insertIfAbsent({ ...base, id: UUID_B, decision: "rejected" })).toBe(false);
    expect((await r.findByCandidate("cand-1"))?.decision).toBe("approved");
  });

  it("replaceOutdated bytter bare ut den beslutningen som ble vurdert som utdatert", async () => {
    const { repo: r } = repo();
    const base = { candidateId: "cand-1", createdAt: TS, updatedAt: TS };
    await r.insertIfAbsent({ ...base, id: UUID_A, decision: "approved" });
    const next = { ...base, id: UUID_B, decision: "rejected" };
    expect(await r.replaceOutdated(UUID_B, next)).toBe(false);
    expect(await r.replaceOutdated(UUID_A, next)).toBe(true);
    expect((await r.findByCandidate("cand-1"))?.decision).toBe("rejected");
  });

  it("avviser ugyldig avgjørelse", async () => {
    const { repo: r } = repo();
    await expect(
      r.upsert({
        id: UUID_A,
        candidateId: "cand-1",
        decision: "maybe",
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
        candidateId: "cand-1",
        decision: "approved",
        createdAt: TS,
        updatedAt: TS,
      }),
    ).rejects.toBeInstanceOf(RepositoryError);
  });

  it("getById kaster når beslutningen ikke finnes", async () => {
    const { repo: r } = repo();
    await expect(r.getById(UUID_A)).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it("list + deleteByCandidate", async () => {
    const { repo: r } = repo();
    await r.upsert({
      id: UUID_A,
      candidateId: "cand-1",
      decision: "approved",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(await r.list()).toHaveLength(1);
    expect(await r.deleteByCandidate("cand-1")).toBe(true);
    expect(await r.list()).toHaveLength(0);
  });
});

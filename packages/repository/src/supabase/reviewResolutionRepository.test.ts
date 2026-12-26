import { describe, expect, it } from "vitest";
import { SupabaseReviewResolutionRepository } from "./reviewResolutionRepository";
import type { ReviewResolutionRow, ReviewResolutionRowStore } from "./reviewResolutionRow";
import { EntityNotFoundError, RepositoryError, RepositoryValidationError } from "../errors";

const TS = "2026-06-25T00:00:00.000Z";
const UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Fake store som speiler DB-semantikken: PK på id + UNIQUE(issue_id) via upsert. */
class FakeStore implements ReviewResolutionRowStore {
  readonly rows = new Map<string, ReviewResolutionRow>(); // nøkkel: issue_id
  async upsertByIssue(row: ReviewResolutionRow): Promise<void> {
    this.rows.set(row.issue_id, row);
  }
  async insertIfAbsent(row: ReviewResolutionRow): Promise<boolean> {
    if (this.rows.has(row.issue_id)) return false;
    this.rows.set(row.issue_id, row);
    return true;
  }
  async replaceById(previousId: string, row: ReviewResolutionRow): Promise<boolean> {
    if (this.rows.get(row.issue_id)?.id !== previousId) return false;
    this.rows.set(row.issue_id, row);
    return true;
  }
  async selectById(id: string): Promise<ReviewResolutionRow | null> {
    return [...this.rows.values()].find((r) => r.id === id) ?? null;
  }
  async selectByIssue(issueId: string): Promise<ReviewResolutionRow | null> {
    return this.rows.get(issueId) ?? null;
  }
  async selectAll(): Promise<ReviewResolutionRow[]> {
    return [...this.rows.values()];
  }
  async deleteByIssue(issueId: string): Promise<boolean> {
    return this.rows.delete(issueId);
  }
}

function repo(): { repo: SupabaseReviewResolutionRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseReviewResolutionRepository(store), store };
}

describe("SupabaseReviewResolutionRepository", () => {
  it("upsert validerer og lagrer en choose_match med structuredPayload", async () => {
    const { repo: r, store } = repo();
    const saved = await r.upsert({
      id: UUID_A,
      issueId: "issue-cand-1-uncertain_ingredient_match-line0",
      action: "choose_match",
      structuredPayload: { matchedIngredientId: "ing-mvt-lok" },
      createdAt: TS,
      updatedAt: TS,
    });
    expect(saved.action).toBe("choose_match");
    // jsonb-feltet skal tur-returneres uendret.
    expect(store.rows.get(saved.issueId)?.structured_payload).toEqual({
      matchedIngredientId: "ing-mvt-lok",
    });
    expect((await r.findByIssue(saved.issueId))?.structuredPayload).toEqual({
      matchedIngredientId: "ing-mvt-lok",
    });
  });

  it("upsert erstatter forrige resolusjon for samme issue (én per issue)", async () => {
    const { repo: r, store } = repo();
    await r.upsert({
      id: UUID_A,
      issueId: "issue-1",
      action: "dismiss",
      createdAt: TS,
      updatedAt: TS,
    });
    await r.upsert({
      id: UUID_B,
      issueId: "issue-1",
      action: "remove",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(store.rows.size).toBe(1);
    expect((await r.findByIssue("issue-1"))?.action).toBe("remove");
  });

  it("insertIfAbsent overskriver aldri en eksisterende beslutning", async () => {
    const { repo: r } = repo();
    const base = { issueId: "issue-2", createdAt: TS, updatedAt: TS };
    expect(await r.insertIfAbsent({ ...base, id: UUID_A, action: "dismiss" })).toBe(true);
    expect(await r.insertIfAbsent({ ...base, id: UUID_B, action: "remove" })).toBe(false);
    expect((await r.findByIssue("issue-2"))?.action).toBe("dismiss");
  });

  it("replaceOutdated bytter bare ut raden den ble bedt om", async () => {
    const { repo: r } = repo();
    const base = { issueId: "issue-3", createdAt: TS, updatedAt: TS };
    await r.insertIfAbsent({ ...base, id: UUID_A, action: "dismiss" });
    expect(await r.replaceOutdated(UUID_A, { ...base, id: UUID_B, action: "remove" })).toBe(true);
    // Raden er alt byttet: et samtidig forsøk skal ikke skrive over den nye beslutningen.
    expect(await r.replaceOutdated(UUID_A, { ...base, id: UUID_A, action: "dismiss" })).toBe(false);
    expect((await r.findByIssue("issue-3"))?.action).toBe("remove");
  });

  it("avviser en handling som mangler påkrevd input (enter_data uten freeText)", async () => {
    const { repo: r } = repo();
    await expect(
      r.upsert({
        id: UUID_A,
        issueId: "issue-1",
        action: "enter_data",
        createdAt: TS,
        updatedAt: TS,
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("krever UUID på resolusjonens id i produksjon", async () => {
    const { repo: r } = repo();
    await expect(
      r.upsert({
        id: "res-1",
        issueId: "issue-1",
        action: "dismiss",
        createdAt: TS,
        updatedAt: TS,
      }),
    ).rejects.toBeInstanceOf(RepositoryError);
  });

  it("getById kaster når resolusjonen ikke finnes", async () => {
    const { repo: r } = repo();
    await expect(r.getById(UUID_A)).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it("list + deleteByIssue", async () => {
    const { repo: r } = repo();
    await r.upsert({
      id: UUID_A,
      issueId: "issue-1",
      action: "dismiss",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(await r.list()).toHaveLength(1);
    expect(await r.deleteByIssue("issue-1")).toBe(true);
    expect(await r.list()).toHaveLength(0);
  });
});

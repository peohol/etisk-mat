import { describe, expect, it } from "vitest";
import { SupabaseReviewResolutionAuditRepository } from "./reviewResolutionAuditRepository";
import type {
  ReviewResolutionAuditRow,
  ReviewResolutionAuditRowStore,
} from "./reviewResolutionAuditRow";
import { RepositoryError, RepositoryValidationError } from "../errors";

const UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const UUID_C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

/** Fake append-only store: insert legger til en rad; ingen update/delete. */
class FakeStore implements ReviewResolutionAuditRowStore {
  readonly rows: ReviewResolutionAuditRow[] = [];
  async insert(row: ReviewResolutionAuditRow): Promise<void> {
    this.rows.push(row);
  }
  async selectByIssue(issueId: string): Promise<ReviewResolutionAuditRow[]> {
    return this.rows.filter((r) => r.issue_id === issueId);
  }
  async selectByCandidate(candidateId: string): Promise<ReviewResolutionAuditRow[]> {
    return this.rows.filter((r) => r.candidate_id === candidateId);
  }
  async selectAll(): Promise<ReviewResolutionAuditRow[]> {
    return [...this.rows];
  }
}

function repo(): { repo: SupabaseReviewResolutionAuditRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseReviewResolutionAuditRepository(store), store };
}

describe("SupabaseReviewResolutionAuditRepository", () => {
  it("append validerer og skriver en hendelse med snapshot (jsonb tur-retur)", async () => {
    const { repo: r, store } = repo();
    const saved = await r.append({
      id: UUID_A,
      issueId: "issue-1",
      candidateId: "cand-1",
      event: "applied",
      action: "choose_match",
      structuredPayload: { matchedIngredientId: "ing-mvt-lok" },
      recordedAt: "2026-06-25T10:00:00.000Z",
    });
    expect(saved.event).toBe("applied");
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]?.structured_payload).toEqual({ matchedIngredientId: "ing-mvt-lok" });
    const list = await r.listByIssue("issue-1");
    expect(list[0]?.structuredPayload).toEqual({ matchedIngredientId: "ing-mvt-lok" });
  });

  it("er append-only: flere hendelser for samme issue beholdes alle", async () => {
    const { repo: r } = repo();
    await r.append({
      id: UUID_A,
      issueId: "issue-1",
      event: "applied",
      action: "dismiss",
      recordedAt: "2026-06-25T10:00:00.000Z",
    });
    await r.append({
      id: UUID_B,
      issueId: "issue-1",
      event: "undone",
      action: "dismiss",
      recordedAt: "2026-06-25T12:00:00.000Z",
    });
    const list = await r.listByIssue("issue-1");
    expect(list).toHaveLength(2);
    // Nyeste først.
    expect(list.map((e) => e.event)).toEqual(["undone", "applied"]);
  });

  it("listByCandidate filtrerer på kandidat og sorterer nyeste først", async () => {
    const { repo: r } = repo();
    await r.append({
      id: UUID_A,
      issueId: "issue-1",
      candidateId: "cand-1",
      event: "applied",
      action: "dismiss",
      recordedAt: "2026-06-25T09:00:00.000Z",
    });
    await r.append({
      id: UUID_B,
      issueId: "issue-2",
      candidateId: "cand-1",
      event: "applied",
      action: "dismiss",
      recordedAt: "2026-06-25T11:00:00.000Z",
    });
    await r.append({
      id: UUID_C,
      issueId: "issue-3",
      candidateId: "cand-2",
      event: "applied",
      action: "dismiss",
      recordedAt: "2026-06-25T13:00:00.000Z",
    });
    const list = await r.listByCandidate("cand-1");
    expect(list.map((e) => e.issueId)).toEqual(["issue-2", "issue-1"]);
  });

  it("avviser en hendelse som mangler påkrevd payload-snapshot (choose_match uten structuredPayload)", async () => {
    const { repo: r } = repo();
    await expect(
      r.append({
        id: UUID_A,
        issueId: "issue-1",
        event: "applied",
        action: "choose_match",
        recordedAt: "2026-06-25T10:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("avviser en ugyldig event", async () => {
    const { repo: r } = repo();
    await expect(
      r.append({
        id: UUID_A,
        issueId: "issue-1",
        event: "bogus",
        action: "dismiss",
        recordedAt: "2026-06-25T10:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("krever UUID på radens id i produksjon", async () => {
    const { repo: r } = repo();
    await expect(
      r.append({
        id: "audit-1",
        issueId: "issue-1",
        event: "applied",
        action: "dismiss",
        recordedAt: "2026-06-25T10:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(RepositoryError);
  });
});

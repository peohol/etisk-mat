import { describe, expect, it } from "vitest";
import {
  currentRecipeReviewDecisions,
  pendingReviewCandidateIds,
  RecipeReviewDecision,
  type RecipeVersionStarts,
} from "./recipeReviewDecision";

const TS = "2026-06-15T00:00:00.000Z";
const base = {
  id: "rev-1",
  candidateId: "e3f7502e-7586-44b0-bb6f-fc7d8651c468",
  createdAt: TS,
  updatedAt: TS,
};

describe("RecipeReviewDecision", () => {
  it("godtar approved og rejected", () => {
    expect(RecipeReviewDecision.parse({ ...base, decision: "approved" }).decision).toBe("approved");
    expect(RecipeReviewDecision.parse({ ...base, decision: "rejected" }).decision).toBe("rejected");
  });

  it("avviser ukjent decision", () => {
    expect(RecipeReviewDecision.safeParse({ ...base, decision: "maybe" }).success).toBe(false);
  });

  it("tar med valgfri notes/reviewedBy", () => {
    const parsed = RecipeReviewDecision.parse({
      ...base,
      decision: "rejected",
      notes: "For tynt datagrunnlag.",
      reviewedBy: "peder",
    });
    expect(parsed.notes).toBe("For tynt datagrunnlag.");
    expect(parsed.reviewedBy).toBe("peder");
  });
});

describe("pendingReviewCandidateIds", () => {
  it("returnerer kandidater uten beslutning", () => {
    const decisions = [
      RecipeReviewDecision.parse({ ...base, candidateId: "c1", decision: "approved" }),
    ];
    expect(pendingReviewCandidateIds(["c1", "c2", "c3"], decisions)).toEqual(["c2", "c3"]);
  });

  it("tom kø når alt er avgjort", () => {
    const decisions = [
      RecipeReviewDecision.parse({ ...base, candidateId: "c1", decision: "rejected" }),
    ];
    expect(pendingReviewCandidateIds(["c1"], decisions)).toEqual([]);
  });
});

describe("currentRecipeReviewDecisions", () => {
  const applies = (starts: RecipeVersionStarts) =>
    currentRecipeReviewDecisions(
      [RecipeReviewDecision.parse({ ...base, candidateId: "c1", decision: "approved" })],
      [{ id: "c1", ...starts }],
    ).length === 1;
  const BEFORE = "2026-06-14T00:00:00.000Z";
  const AFTER = "2026-06-16T00:00:00.000Z";

  it("gjelder til oppskriften begynner på en ny versjon, uansett hvorfor (#786, #794)", () => {
    expect(applies({})).toBe(true);
    expect(applies({ sourceRefetchedAt: BEFORE, reworkStartedAt: BEFORE })).toBe(true);
    expect(applies({ sourceRefetchedAt: AFTER, reworkStartedAt: BEFORE })).toBe(false);
    expect(applies({ sourceRefetchedAt: BEFORE, reworkStartedAt: AFTER })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { RecipeReviewDecision } from "@etisk-mat/domain";
import { planRecipeReviewApplication, type RecipeCandidateRef } from "./applyRecipeReviews";

const TS = "2026-06-15T00:00:00.000Z";

function decision(
  candidateId: string,
  d: "approved" | "rejected",
  extra: Partial<{ notes: string }> = {},
): RecipeReviewDecision {
  return RecipeReviewDecision.parse({
    id: `${candidateId}-rev`,
    candidateId,
    decision: d,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });
}

const NEEDS_REVIEW: RecipeCandidateRef = { id: "c1", status: "needs_review", recipeId: "recipe-1" };

describe("planRecipeReviewApplication", () => {
  it("godkjent kandidat til vurdering planlegges for publisering", () => {
    const plan = planRecipeReviewApplication({
      candidates: [NEEDS_REVIEW],
      decisions: [decision("c1", "approved")],
    });
    expect(plan.publish).toEqual([{ candidateId: "c1", recipeId: "recipe-1" }]);
    expect(plan.reject).toEqual([]);
  });

  it("avvist kandidat planlegges for forkasting, med notat", () => {
    const plan = planRecipeReviewApplication({
      candidates: [NEEDS_REVIEW],
      decisions: [decision("c1", "rejected", { notes: "For tynt." })],
    });
    expect(plan.reject).toEqual([{ candidateId: "c1", notes: "For tynt." }]);
    expect(plan.publish).toEqual([]);
  });

  it("hopper over beslutning for kandidat som ikke står til vurdering (idempotent)", () => {
    const plan = planRecipeReviewApplication({
      candidates: [{ id: "c1", status: "published", recipeId: "recipe-1" }],
      decisions: [decision("c1", "approved")],
    });
    expect(plan.publish).toEqual([]);
    expect(plan.skipped[0]?.reason).toContain("published");
  });

  it("en tilbakeholdt kandidat kan forkastes, men ikke publiseres (ADR 0187)", () => {
    const held: RecipeCandidateRef = {
      id: "c2",
      status: "blocked_on_ingredients",
      recipeId: "recipe-2",
    };
    const rejected = planRecipeReviewApplication({
      candidates: [held],
      decisions: [decision("c2", "rejected", { notes: "Ingen mengder." })],
    });
    expect(rejected.reject).toEqual([{ candidateId: "c2", notes: "Ingen mengder." }]);
    const approved = planRecipeReviewApplication({
      candidates: [held],
      decisions: [decision("c2", "approved")],
    });
    expect(approved.publish).toEqual([]);
    expect(approved.skipped[0]?.reason).toContain("blocked_on_ingredients");
  });

  it("hopper over beslutning for ukjent kandidat", () => {
    const plan = planRecipeReviewApplication({
      candidates: [],
      decisions: [decision("ukjent", "approved")],
    });
    expect(plan.skipped[0]?.reason).toContain("ukjent kandidat");
  });

  it("godkjent uten recipeId hoppes over med advarsel", () => {
    const plan = planRecipeReviewApplication({
      candidates: [{ id: "c1", status: "needs_review" }],
      decisions: [decision("c1", "approved")],
    });
    expect(plan.publish).toEqual([]);
    expect(plan.warnings.length).toBe(1);
    expect(plan.skipped[0]?.reason).toContain("recipeId");
  });

  it("publiserings-guard (ADR 0161): godkjenning nektes når kandidaten har uanvendte resolusjoner", () => {
    const plan = planRecipeReviewApplication({
      candidates: [NEEDS_REVIEW],
      decisions: [decision("c1", "approved")],
      unappliedResolutionIssueIds: new Map([["c1", ["issue-a", "issue-b"]]]),
    });
    expect(plan.publish).toEqual([]);
    expect(plan.skipped[0]?.reason).toContain("apply-review-issues");
    expect(plan.warnings[0]).toContain("issue-a, issue-b");
  });

  it("publiserings-guard rører ikke forkasting eller andre kandidater", () => {
    const plan = planRecipeReviewApplication({
      candidates: [NEEDS_REVIEW, { id: "c2", status: "needs_review", recipeId: "recipe-2" }],
      decisions: [decision("c1", "rejected"), decision("c2", "approved")],
      unappliedResolutionIssueIds: new Map([["c1", ["issue-a"]]]),
    });
    // c1 forkastes selv med uanvendte resolusjoner (forkasting publiserer ingenting utdatert),
    // og c2 (uten uanvendte resolusjoner) publiseres som normalt.
    expect(plan.reject).toEqual([{ candidateId: "c1" }]);
    expect(plan.publish).toEqual([{ candidateId: "c2", recipeId: "recipe-2" }]);
    expect(plan.skipped).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { ReviewIssue, ReviewResolution } from "@etisk-mat/domain";
import { countCandidateStatuses, countOpenReviewIssuesForCandidates } from "./admin-dashboard";

const TS = "2026-06-25T00:00:00.000Z";

function issue(id: string, candidateId: string): ReviewIssue {
  return ReviewIssue.parse({
    id,
    kind: "unused_equipment",
    severity: "warning",
    subjectType: "equipment",
    candidateId,
    equipmentName: "Kjele",
    explanation: "x",
    detectedAt: TS,
  });
}

function resolution(issueId: string): ReviewResolution {
  return ReviewResolution.parse({
    id: `res-${issueId}`,
    issueId,
    action: "dismiss",
    createdAt: TS,
    updatedAt: TS,
  });
}

describe("countCandidateStatuses", () => {
  it("grupperer i til vurdering / under arbeid / forkastet", () => {
    const counts = countCandidateStatuses([
      "needs_review",
      "rejected",
      "scored",
      "equipped",
      "published", // teller ikke i noen av gruppene
      "needs_review",
    ]);
    expect(counts).toEqual({ needsReview: 2, inProgress: 2, rejected: 1 });
  });

  it("tom liste gir bare nuller", () => {
    expect(countCandidateStatuses([])).toEqual({ needsReview: 0, inProgress: 0, rejected: 0 });
  });
});

describe("countOpenReviewIssuesForCandidates", () => {
  it("teller bare åpne issues på kandidatene som er oppgitt (actionable)", () => {
    const issues = [issue("i-a", "cand-a"), issue("i-b", "cand-b"), issue("i-c", "cand-published")];
    // Kun cand-a og cand-b er til vurdering; cand-published lenkes ikke fra køen og skal ikke telles.
    expect(countOpenReviewIssuesForCandidates(issues, [], ["cand-a", "cand-b"])).toBe(2);
  });

  it("trekker fra issues som har en resolusjon", () => {
    const issues = [issue("i-a", "cand-a"), issue("i-b", "cand-a")];
    expect(countOpenReviewIssuesForCandidates(issues, [resolution("i-a")], ["cand-a"])).toBe(1);
  });

  it("teller 0 når ingen kandidater er actionable", () => {
    expect(countOpenReviewIssuesForCandidates([issue("i-a", "cand-a")], [], [])).toBe(0);
  });
});

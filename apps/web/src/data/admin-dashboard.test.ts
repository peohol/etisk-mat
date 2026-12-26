import { describe, expect, it } from "vitest";
import { countCandidateStatuses } from "./admin-dashboard";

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

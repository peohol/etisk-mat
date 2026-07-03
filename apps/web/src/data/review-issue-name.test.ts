import { describe, expect, it } from "vitest";
import { ReviewIssue } from "@etisk-mat/domain";
import type { CandidateIngredientNames } from "./recipe-review";
import {
  resolveIssueIngredientName,
  reviewIssueHeadline,
  reviewIssueExplanationText,
} from "./review-issue-name";

const TS = "2026-07-03T00:00:00.000Z";

function welfareIssue(): ReviewIssue {
  return ReviewIssue.parse({
    id: "issue-1",
    kind: "missing_welfare",
    severity: "warning",
    subjectType: "recipe_line",
    candidateId: "cand-1",
    ingredientId: "ing-mvt-feta",
    linePosition: 1,
    explanation:
      "Ingrediensen på linje 2 er animalsk, men mangler dyrevelferdsdata. Skaff velferdsdata, eller bekreft.",
    detectedAt: TS,
  });
}

const names: CandidateIngredientNames = {
  byLinePosition: new Map([[1, "Fetaost"]]),
  byIngredientId: new Map([["ing-mvt-feta", "Fetaost"]]),
};

describe("review-issue-name", () => {
  it("slår opp navnet via linjeposisjon", () => {
    expect(resolveIssueIngredientName(welfareIssue(), names)).toBe("Fetaost");
  });

  it("faller tilbake til ingrediens-id når linjeposisjon ikke er navngitt", () => {
    const onlyById: CandidateIngredientNames = {
      byLinePosition: new Map(),
      byIngredientId: new Map([["ing-mvt-feta", "Fetaost"]]),
    };
    expect(resolveIssueIngredientName(welfareIssue(), onlyById)).toBe("Fetaost");
  });

  it("overskrift bruker navnet og dropper «(linje N)»", () => {
    expect(reviewIssueHeadline(welfareIssue(), "Fetaost")).toBe("Fetaost – mangler dyrevelferdsdata");
  });

  it("overskrift uten navn beholder den vanlige etiketten med linjenr.", () => {
    expect(reviewIssueHeadline(welfareIssue())).toBe("Mangler dyrevelferdsdata (linje 2)");
  });

  it("forklaring bytter «Ingrediensen på linje N» med navnet", () => {
    expect(reviewIssueExplanationText(welfareIssue(), "Fetaost")).toContain("Fetaost er animalsk");
    expect(reviewIssueExplanationText(welfareIssue(), "Fetaost")).not.toContain("linje 2");
  });

  it("forklaring uten navn er uendret", () => {
    expect(reviewIssueExplanationText(welfareIssue())).toContain("Ingrediensen på linje 2");
  });
});

import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "./recipe";
import { ReviewIssue } from "./reviewIssue";
import {
  detectRecipeShapeReviewIssues,
  noteContainsQuantity,
  reviewIssueGateLabel,
} from "./reviewIssueDetection";

const TS = "2026-06-25T00:00:00.000Z";

function line(partial: Partial<RecipeIngredient> & { ingredientId: string }): RecipeIngredient {
  return { optional: false, ...partial } as RecipeIngredient;
}

describe("noteContainsQuantity", () => {
  it("flagger ulovlige mengde-/volum-/vekt-notater", () => {
    for (const note of [
      "ca. 2 kopper",
      "omtrent 100 g",
      "1 håndfull",
      "litt ekstra",
      "en klype",
      "rikelig",
      "ca 5 dl",
      "2 ss, smeltet",
    ]) {
      expect(noteContainsQuantity(note), note).toBe(true);
    }
  });

  it("godtar lovlige forberedelses-notater", () => {
    for (const note of [
      "uten frø",
      "finhakket",
      "revet",
      "romtemperert",
      "avrent",
      "delt i to",
      "skåret i grove biter",
      "i ingefær",
    ]) {
      expect(noteContainsQuantity(note), note).toBe(false);
    }
  });
});

describe("detectRecipeShapeReviewIssues", () => {
  it("flagger optional, unspecifiedQuantity og mengde-i-note – men ikke rene notater", () => {
    const issues = detectRecipeShapeReviewIssues(
      "cand-1",
      [
        line({ ingredientId: "ing-salt", unspecifiedQuantity: true }),
        line({ ingredientId: "ing-lok", optional: true }),
        line({ ingredientId: "ing-tomat", note: "ca. 2 kopper, uten frø" }),
        line({ ingredientId: "ing-egg", note: "romtemperert" }),
      ],
      TS,
    );
    expect(issues.map((i) => i.kind)).toEqual([
      "ill_defined_quantity",
      "optional_ingredient",
      "quantity_in_note",
    ]);
    expect(issues.every((i) => i.severity === "blocker")).toBe(true);
  });

  it("kobler issuet til riktig linje og ingrediens, med deterministisk id", () => {
    const [issue] = detectRecipeShapeReviewIssues(
      "cand-1",
      [line({ ingredientId: "ing-lok", optional: true })],
      TS,
    );
    expect(issue?.subjectType).toBe("recipe_line");
    expect(issue?.candidateId).toBe("cand-1");
    expect(issue?.ingredientId).toBe("ing-lok");
    expect(issue?.linePosition).toBe(0);
    expect(issue?.id).toBe("issue-cand-1-optional_ingredient-line0");
  });

  it("er deterministisk for samme inndata", () => {
    const lines = [line({ ingredientId: "ing-lok", optional: true })];
    expect(detectRecipeShapeReviewIssues("cand-1", lines, TS)).toEqual(
      detectRecipeShapeReviewIssues("cand-1", lines, TS),
    );
  });

  it("ren oppskrift gir ingen issues", () => {
    expect(
      detectRecipeShapeReviewIssues(
        "cand-1",
        [line({ ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", note: "finhakket" })],
        TS,
      ),
    ).toEqual([]);
  });
});

describe("reviewIssueGateLabel", () => {
  it("gir kort etikett med linjenummer (1-basert)", () => {
    const issue = ReviewIssue.parse({
      id: "i1",
      kind: "optional_ingredient",
      severity: "blocker",
      subjectType: "recipe_line",
      candidateId: "c",
      linePosition: 1,
      explanation: "x",
      detectedAt: TS,
    });
    expect(reviewIssueGateLabel(issue)).toBe("Valgfri ingrediens (linje 2)");
  });

  it("inkluderer utstyrsnavn for equipment-issues", () => {
    const issue = ReviewIssue.parse({
      id: "i2",
      kind: "unused_equipment",
      severity: "warning",
      subjectType: "equipment",
      candidateId: "c",
      equipmentName: "Liten bolle",
      explanation: "x",
      detectedAt: TS,
    });
    expect(reviewIssueGateLabel(issue)).toBe("Ubrukt utstyr/beholder: Liten bolle");
  });
});

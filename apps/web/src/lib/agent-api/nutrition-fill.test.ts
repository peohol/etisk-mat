import { describe, expect, it } from "vitest";
import {
  isSameAgentNutritionFill,
  nutritionFillBlockedReason,
  nutritionSnapshotFillBlock,
  NUTRITION_BORROWS_UNVERIFIED_REASON,
  NUTRITION_EXISTING_SNAPSHOT_REASON,
  NUTRITION_SNAPSHOTS_UNVERIFIED_REASON,
  NUTRITION_EXISTING_BORROW_REASON,
  NUTRITION_UNKNOWN_BORROWER_REASON,
} from "./nutrition-fill";

const RATIONALE = "Kjernemelk ligner lettmelk i næringsinnhold.";

describe("agentens næringslån", () => {
  it("blokkeres når ingrediensen ikke kan låne, eller allerede har et lån", () => {
    expect(nutritionFillBlockedReason("ing-a", false, [])).toBe(NUTRITION_UNKNOWN_BORROWER_REASON);
    const existing = [{ ingredientId: "ing-a", densityFromId: "ing-mvt-b", rationale: "vekt" }];
    expect(nutritionFillBlockedReason("ing-a", true, existing)).toBe(
      NUTRITION_EXISTING_BORROW_REASON,
    );
    expect(nutritionFillBlockedReason("ing-c", true, existing)).toBeNull();
  });

  it("blokkeres (fail closed) når lånene ikke kunne leses", () => {
    expect(nutritionFillBlockedReason("ing-c", true, null)).toBe(
      NUTRITION_BORROWS_UNVERIFIED_REASON,
    );
  });

  it("erstatter aldri en gjeldende Matvaretabellen-rad, og stopper når radene ikke kan leses", () => {
    expect(nutritionSnapshotFillBlock("ing-a", null)).toEqual({
      code: "unavailable",
      message: NUTRITION_SNAPSHOTS_UNVERIFIED_REASON,
    });
    expect(nutritionSnapshotFillBlock("ing-a", [{ ingredientId: "ing-a" }])).toEqual({
      code: "already_covered",
      message: NUTRITION_EXISTING_SNAPSHOT_REASON,
    });
    expect(nutritionSnapshotFillBlock("ing-b", [{ ingredientId: "ing-a" }])).toBeNull();
    expect(nutritionSnapshotFillBlock("ing-b", [])).toBeNull();
  });

  it("bare et uendret agentlån kjennes igjen og kan fjernes", () => {
    const stored = { ingredientId: "ing-a", nutritionFromId: "ing-mvt-b", rationale: RATIONALE };
    expect(isSameAgentNutritionFill(stored, "ing-mvt-b", RATIONALE)).toBe(true);
    expect(isSameAgentNutritionFill(undefined, "ing-mvt-b", RATIONALE)).toBe(false);
    expect(isSameAgentNutritionFill(stored, "ing-mvt-c", RATIONALE)).toBe(false);
    expect(isSameAgentNutritionFill(stored, "ing-mvt-b", "Annen begrunnelse.")).toBe(false);
    // En redaktør har utvidet lånet med vekt: ikke agentens fylling lenger.
    expect(
      isSameAgentNutritionFill({ ...stored, densityFromId: "ing-mvt-b" }, "ing-mvt-b", RATIONALE),
    ).toBe(false);
  });
});

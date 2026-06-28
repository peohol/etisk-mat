import { describe, expect, it } from "vitest";
import { IngredientReviewDecision, pendingReviewIngredientIds } from "./ingredientReviewDecision";

const TS = "2026-06-13T00:00:00.000Z";
const base = { id: "rev-1", ingredientId: "ing-vann", createdAt: TS, updatedAt: TS };

describe("IngredientReviewDecision", () => {
  it("godtar approved_new og rejected uten matchedIngredientId", () => {
    expect(IngredientReviewDecision.parse({ ...base, decision: "approved_new" }).decision).toBe(
      "approved_new",
    );
    expect(IngredientReviewDecision.parse({ ...base, decision: "rejected" }).decision).toBe(
      "rejected",
    );
  });

  it("krever matchedIngredientId ved matched_existing", () => {
    expect(
      IngredientReviewDecision.safeParse({ ...base, decision: "matched_existing" }).success,
    ).toBe(false);
    expect(
      IngredientReviewDecision.safeParse({
        ...base,
        decision: "matched_existing",
        matchedIngredientId: "ing-mvt-vann",
      }).success,
    ).toBe(true);
  });

  it("avviser matchedIngredientId når avgjørelsen ikke er matched_existing", () => {
    expect(
      IngredientReviewDecision.safeParse({
        ...base,
        decision: "approved_new",
        matchedIngredientId: "ing-mvt-vann",
      }).success,
    ).toBe(false);
  });
});

describe("pendingReviewIngredientIds", () => {
  it("returnerer kandidater uten beslutning", () => {
    const decisions = [
      IngredientReviewDecision.parse({
        ...base,
        ingredientId: "ing-lok",
        decision: "approved_new",
      }),
    ];
    expect(pendingReviewIngredientIds(["ing-lok", "ing-vann", "ing-revet-ost"], decisions)).toEqual(
      ["ing-vann", "ing-revet-ost"],
    );
  });

  it("tom kø når alt er avgjort", () => {
    const decisions = [
      IngredientReviewDecision.parse({ ...base, ingredientId: "ing-lok", decision: "rejected" }),
    ];
    expect(pendingReviewIngredientIds(["ing-lok"], decisions)).toEqual([]);
  });
});

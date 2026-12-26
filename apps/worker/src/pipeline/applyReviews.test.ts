import { describe, expect, it } from "vitest";
import { IngredientReviewDecision } from "@etisk-mat/domain";
import { planReviewApplication } from "./applyReviews";

const TS = "2026-06-13T00:00:00.000Z";

function decision(
  ingredientId: string,
  d: "approved_new" | "matched_existing" | "rejected",
  matchedIngredientId?: string,
): IngredientReviewDecision {
  return IngredientReviewDecision.parse({
    id: `dec-${ingredientId}`,
    ingredientId,
    decision: d,
    ...(matchedIngredientId ? { matchedIngredientId } : {}),
    createdAt: TS,
    updatedAt: TS,
  });
}

const canonicalIds = new Set(["ing-mvt-lok", "ing-mvt-rode-linser"]);

describe("planReviewApplication", () => {
  it("approved_new beholdes uten filendring", () => {
    const plan = planReviewApplication({
      draftIds: ["ing-x"],
      recipes: [],
      decisions: [decision("ing-x", "approved_new")],
      canonicalIds,
    });
    expect(plan.approvedIds).toEqual(["ing-x"]);
    expect(plan.removeDraftIds).toEqual([]);
  });

  it("matched_existing slår sammen: peker om oppskrift og fjerner utkastet", () => {
    const plan = planReviewApplication({
      draftIds: ["ing-rode-linser"],
      recipes: [{ id: "recipe-1", ingredientIds: ["ing-rode-linser", "ing-mvt-lok"] }],
      decisions: [decision("ing-rode-linser", "matched_existing", "ing-mvt-rode-linser")],
      canonicalIds,
    });
    expect(plan.merges).toEqual([{ draftId: "ing-rode-linser", targetId: "ing-mvt-rode-linser" }]);
    expect(plan.removeDraftIds).toEqual(["ing-rode-linser"]);
    expect(plan.recipeRemap).toEqual([
      { recipeId: "recipe-1", remap: { "ing-rode-linser": "ing-mvt-rode-linser" } },
    ]);
  });

  it("matched_existing kan slå sammen med et utkast godkjent som nytt (ADR 0180)", () => {
    const plan = planReviewApplication({
      draftIds: ["ing-kylling", "ing-kylling-2"],
      recipes: [{ id: "recipe-1", ingredientIds: ["ing-kylling-2"] }],
      decisions: [
        decision("ing-kylling", "approved_new"),
        decision("ing-kylling-2", "matched_existing", "ing-kylling"),
      ],
      canonicalIds,
    });
    expect(plan.merges).toEqual([{ draftId: "ing-kylling-2", targetId: "ing-kylling" }]);
    expect(plan.recipeRemap).toEqual([
      { recipeId: "recipe-1", remap: { "ing-kylling-2": "ing-kylling" } },
    ]);
    expect(plan.removeDraftIds).toEqual(["ing-kylling-2"]);
  });

  it("matched_existing med ukjent match-mål hoppes over med advarsel", () => {
    const plan = planReviewApplication({
      draftIds: ["ing-x"],
      recipes: [],
      decisions: [decision("ing-x", "matched_existing", "ing-finnes-ikke")],
      canonicalIds,
    });
    expect(plan.merges).toEqual([]);
    expect(plan.removeDraftIds).toEqual([]);
    expect(plan.skipped[0]?.ingredientId).toBe("ing-x");
    expect(plan.warnings.join(" ")).toContain("ing-finnes-ikke");
  });

  it("rejected lar utkastet stå med en advarsel så lenge en oppskrift bruker det", () => {
    const plan = planReviewApplication({
      draftIds: ["ing-feil"],
      recipes: [{ id: "recipe-2", ingredientIds: ["ing-feil", "ing-mvt-lok"] }],
      decisions: [decision("ing-feil", "rejected")],
      canonicalIds,
    });
    expect(plan.rejectedIds).toEqual(["ing-feil"]);
    expect(plan.removeDraftIds).toEqual([]);
    expect(plan.recipeRemap).toEqual([]); // avvist ⇒ ingen automatisk ompeking
    expect(plan.warnings.join(" ")).toContain("recipe-2");
  });

  it("rejected fjerner utkastet når ingen oppskrift bruker det", () => {
    const plan = planReviewApplication({
      draftIds: ["ing-feil"],
      recipes: [{ id: "recipe-2", ingredientIds: ["ing-mvt-lok"] }],
      decisions: [decision("ing-feil", "rejected")],
      canonicalIds,
    });
    expect(plan.removeDraftIds).toEqual(["ing-feil"]);
    expect(plan.warnings).toEqual([]);
  });

  it("beslutning for et id som ikke lenger er utkast hoppes over (idempotent)", () => {
    const plan = planReviewApplication({
      draftIds: [],
      recipes: [],
      decisions: [decision("ing-borte", "approved_new")],
      canonicalIds,
    });
    expect(plan.approvedIds).toEqual([]);
    expect(plan.skipped[0]?.reason).toContain("ikke et aktivt utkast");
  });
});

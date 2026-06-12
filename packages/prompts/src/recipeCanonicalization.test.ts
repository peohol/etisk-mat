import { describe, expect, it } from "vitest";
import { recipeCanonicalizationPrompt } from "./recipeCanonicalization";
import { PROMPT_VERSIONS } from "./versions";

describe("recipeCanonicalizationPrompt (batch, ADR 0056)", () => {
  const prompt = recipeCanonicalizationPrompt({
    references: [
      { recipeIngredientId: "ing-gulrot", sourceLines: ["1 gulrot"] },
      { recipeIngredientId: "ing-misopaste", sourceLines: ["4 ss misopaste"] },
    ],
    candidates: [{ id: "ing-mvt-gulrot", canonicalName: "Gulrot" }],
    minMergeConfidence: 0.7,
  });

  it("inkluderer versjon, referanser med kildelinjer og kandidatene", () => {
    expect(prompt).toContain(PROMPT_VERSIONS.recipeCanonicalization);
    expect(prompt).toContain("ing-gulrot — kildelinjer: «1 gulrot»");
    expect(prompt).toContain("ing-mvt-gulrot: Gulrot");
  });

  it("krever én avgjørelse per referanse og forbyr aggressiv merge", () => {
    expect(prompt).toContain("NØYAKTIG én avgjørelse per referanse");
    expect(prompt).toContain("mergeConfidence >= 0.7");
    expect(prompt).toContain("ALDRI aggressiv merge");
  });

  it("uten kandidater vises create_new/needs_review-hintet", () => {
    const empty = recipeCanonicalizationPrompt({
      references: [{ recipeIngredientId: "ing-tofu", sourceLines: [] }],
      candidates: [],
      minMergeConfidence: 0.7,
    });
    expect(empty).toContain("ingen eksisterende kandidater");
  });
});

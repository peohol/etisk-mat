import { describe, expect, it } from "vitest";
import { guidedStepGenerationPrompt } from "./guidedStepGeneration";
import { PROMPT_VERSIONS } from "./versions";

const ctx = {
  recipeTitle: "Testgryte",
  ingredients: [
    { position: 0, name: "Løk", displayQuantity: 1, displayUnit: "stk", category: "grønnsak", note: "hakket" },
    { position: 1, name: "Salt", displayQuantity: 1, displayUnit: "ts", category: "krydder" },
  ],
  freeformSteps: ["Hakk løken.", "Stek i 3 minutter."],
};

describe("guidedStepGenerationPrompt", () => {
  const prompt = guidedStepGenerationPrompt(ctx);

  it("inkluderer versjon og en eksplisitt konvolutt-utdata med steps/confidence/status", () => {
    expect(prompt).toContain(PROMPT_VERSIONS.guidedStepGeneration);
    expect(prompt).toContain("RecipeStep");
    expect(prompt).toContain("JSON");
    expect(prompt).toContain('"steps"');
    expect(prompt).toContain('"confidence"');
    expect(prompt).toContain('"status"');
    // confidence/status skal høre til konvolutten, ikke det enkelte steget.
    expect(prompt).toContain("KONVOLUTTEN");
  });

  it("koder inn fire-faser-flyten og kategorisert finn frem", () => {
    expect(prompt).toContain("INGREDIENSER");
    expect(prompt).toContain("UTSTYR");
    expect(prompt).toContain("FORBEREDELSER");
    expect(prompt).toContain("TILBEREDING");
    expect(prompt).toContain("mellomlagringsbeholdere");
  });

  it("ber agenten referere ingredienslinjer på posisjon, ikke ingrediens-id", () => {
    expect(prompt).toContain("recipeIngredientPosition");
    expect(prompt).toContain("IKKE ingrediens-id");
  });

  it("krever norsk bokmål, confidence og needs_review", () => {
    expect(prompt).toContain("norsk bokmål");
    expect(prompt).toContain("confidence");
    expect(prompt).toContain("needs_review");
  });

  it("tar med oppskriftens ingredienser (med posisjon) og fritekst-steg", () => {
    expect(prompt).toContain("Testgryte");
    expect(prompt).toContain("[0] 1 stk Løk (hakket)");
    expect(prompt).toContain("[1] 1 ts Salt");
    expect(prompt).toContain("Hakk løken.");
    expect(prompt).toContain("Stek i 3 minutter.");
  });
});

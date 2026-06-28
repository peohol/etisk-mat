import { describe, expect, it } from "vitest";
import { substitutionSuggestionPrompt } from "./substitutionSuggestion";
import { PROMPT_VERSIONS } from "./versions";

const ctx = {
  recipeTitle: "Eggerøre",
  ingredients: [
    {
      position: 0,
      ingredientId: "ing-smor",
      name: "Smør",
      displayQuantity: 20,
      displayUnit: "g",
      category: "meieri",
      note: "smeltet",
    },
    { position: 1, ingredientId: "ing-salt", name: "Salt", displayQuantity: 1, displayUnit: "ts" },
  ],
  availableIngredients: [
    { id: "ing-olivenolje", name: "Olivenolje", category: "olje" },
    { id: "ing-rapsolje", name: "Rapsolje", category: "olje" },
  ],
};

describe("substitutionSuggestionPrompt", () => {
  const prompt = substitutionSuggestionPrompt(ctx);

  it("inkluderer versjon og en eksplisitt konvolutt-utdata med suggestions/status", () => {
    expect(prompt).toContain(PROMPT_VERSIONS.substitutionSuggestion);
    expect(prompt).toContain("SubstitutionSuggestionResult");
    expect(prompt).toContain("JSON");
    expect(prompt).toContain('"suggestions"');
    expect(prompt).toContain('"status"');
    expect(prompt).toContain("KONVOLUTTEN");
  });

  it("holder LLM til tekst-tolkning og forbyr deterministiske faktatall (prinsipp 9)", () => {
    expect(prompt).toContain("tekst-tolkning");
    expect(prompt).toContain("IKKE produser deterministiske faktatall");
    expect(prompt).toContain("næring");
  });

  it("ber agenten referere linjer på posisjon og bruke korpus-id-er", () => {
    expect(prompt).toContain("recipeIngredientPosition");
    expect(prompt).toContain("Ikke dikt opp id-er");
    expect(prompt).toContain("ALDRI være den samme ingrediensen");
  });

  it("krever norsk bokmål, confidence og needs_review", () => {
    expect(prompt).toContain("norsk bokmål");
    expect(prompt).toContain("confidence");
    expect(prompt).toContain("needs_review");
  });

  it("tar med oppskriftens linjer (posisjon + id) og kandidat-erstatninger", () => {
    expect(prompt).toContain("Eggerøre");
    expect(prompt).toContain("[0] 20 g Smør {id: ing-smor} (smeltet)");
    expect(prompt).toContain("[1] 1 ts Salt {id: ing-salt}");
    expect(prompt).toContain("Olivenolje {id: ing-olivenolje}");
    expect(prompt).toContain("Rapsolje {id: ing-rapsolje}");
  });
});

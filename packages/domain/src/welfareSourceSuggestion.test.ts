import { describe, expect, it } from "vitest";
import {
  buildWelfareSourceFromSuggestion,
  WelfareSourceSuggestionResult,
  welfareSourceSuggestionSchemaFor,
} from "./welfareSourceSuggestion";

const baseSuggestion = {
  ingredientId: "ing-mvt-geitost",
  sourceAnimal: "geit" as const,
  rationale: "Geitost er et geitemelkprodukt.",
  confidence: 0.8,
};

describe("WelfareSourceSuggestionResult (ADR 0138)", () => {
  it("godtar et entydig kildedyr fra vokabularet", () => {
    const parsed = WelfareSourceSuggestionResult.parse({ suggestion: baseSuggestion });
    expect(parsed.suggestion.sourceAnimal).toBe("geit");
    expect(parsed.status).toBe("needs_review");
  });

  it("godtar «usikker» (sourceAnimal = null)", () => {
    const parsed = WelfareSourceSuggestionResult.parse({
      suggestion: {
        ...baseSuggestion,
        sourceAnimal: null,
        rationale: "Ost uten oppgitt dyreslag.",
      },
    });
    expect(parsed.suggestion.sourceAnimal).toBeNull();
  });

  it("avviser oppdiktet/ikke-rubrikk-dekt dyr (struts)", () => {
    expect(
      WelfareSourceSuggestionResult.safeParse({
        suggestion: { ...baseSuggestion, sourceAnimal: "struts" },
      }).success,
    ).toBe(false);
  });

  it("kan ikke ha status 'published' direkte (agent-vurdering)", () => {
    expect(
      WelfareSourceSuggestionResult.safeParse({ suggestion: baseSuggestion, status: "published" })
        .success,
    ).toBe(false);
  });
});

describe("welfareSourceSuggestionSchemaFor (bundet til ingrediensen)", () => {
  it("avviser et forslag for en annen ingrediens enn den vi spurte om", () => {
    const schema = welfareSourceSuggestionSchemaFor("ing-mvt-geitost");
    expect(schema.safeParse({ suggestion: baseSuggestion }).success).toBe(true);
    expect(
      schema.safeParse({ suggestion: { ...baseSuggestion, ingredientId: "ing-mvt-annet" } })
        .success,
    ).toBe(false);
  });
});

describe("buildWelfareSourceFromSuggestion (review→persistens-bro)", () => {
  it("bygger en validert IngredientWelfareSource med provenanceRunId", () => {
    const result = buildWelfareSourceFromSuggestion(baseSuggestion, { provenanceRunId: "run-123" });
    expect(result).toEqual({
      ingredientId: "ing-mvt-geitost",
      sourceAnimal: "geit",
      rationale: "Geitost er et geitemelkprodukt.",
      provenanceRunId: "run-123",
    });
  });

  it("kaster for «usikker»-forslag (tvetydig opphav skal til admin-review, ikke auto-innhentes)", () => {
    expect(() =>
      buildWelfareSourceFromSuggestion(
        { ...baseSuggestion, sourceAnimal: null },
        { provenanceRunId: "run-123" },
      ),
    ).toThrow();
  });
});

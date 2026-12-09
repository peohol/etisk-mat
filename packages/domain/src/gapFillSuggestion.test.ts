import { describe, expect, it } from "vitest";
import { GapFillSuggestionResult, gapFillSuggestionSchemaFor } from "./gapFillSuggestion";

const baseSuggestion = {
  ingredientId: "ing-mvt-kremflote",
  dimension: "nutrition" as const,
  lookupKey: "kremfløte",
  rationale: "Admin peker på at varen heter «kremfløte» i Matvaretabellen.",
  confidence: 0.7,
};

describe("GapFillSuggestionResult (ADR 0147)", () => {
  it("godtar et oppslag med en oppslagsnøkkel", () => {
    const parsed = GapFillSuggestionResult.parse({ suggestion: baseSuggestion });
    expect(parsed.suggestion.lookupKey).toBe("kremfløte");
    expect(parsed.status).toBe("needs_review");
  });

  it("godtar «usikker» (lookupKey = null) med begrunnelse", () => {
    const parsed = GapFillSuggestionResult.parse({
      suggestion: {
        ...baseSuggestion,
        lookupKey: null,
        rationale: "Hintet gir ingen entydig vare å slå opp i Matvaretabellen.",
      },
    });
    expect(parsed.suggestion.lookupKey).toBeNull();
  });

  it("avviser en tom oppslagsnøkkel (bruk null, ikke tom streng)", () => {
    expect(
      GapFillSuggestionResult.safeParse({ suggestion: { ...baseSuggestion, lookupKey: "" } })
        .success,
    ).toBe(false);
  });

  it("avviser en ukjent dimensjon", () => {
    expect(
      GapFillSuggestionResult.safeParse({
        suggestion: { ...baseSuggestion, dimension: "taste" },
      }).success,
    ).toBe(false);
  });

  it("krever en begrunnelse", () => {
    expect(
      GapFillSuggestionResult.safeParse({ suggestion: { ...baseSuggestion, rationale: "" } })
        .success,
    ).toBe(false);
  });

  it("kan ikke ha status 'published' direkte (agent-vurdering)", () => {
    expect(
      GapFillSuggestionResult.safeParse({ suggestion: baseSuggestion, status: "published" })
        .success,
    ).toBe(false);
  });
});

describe("gapFillSuggestionSchemaFor (bundet til hullet)", () => {
  it("godtar et forslag for riktig ingrediens og dimensjon", () => {
    const schema = gapFillSuggestionSchemaFor("ing-mvt-kremflote", "nutrition");
    expect(schema.safeParse({ suggestion: baseSuggestion }).success).toBe(true);
  });

  it("avviser et forslag for en annen ingrediens enn den vi spurte om", () => {
    const schema = gapFillSuggestionSchemaFor("ing-mvt-kremflote", "nutrition");
    expect(
      schema.safeParse({ suggestion: { ...baseSuggestion, ingredientId: "ing-mvt-annet" } })
        .success,
    ).toBe(false);
  });

  it("avviser et forslag for en annen dimensjon enn den vi spurte om", () => {
    const schema = gapFillSuggestionSchemaFor("ing-mvt-kremflote", "nutrition");
    expect(
      schema.safeParse({ suggestion: { ...baseSuggestion, dimension: "price" } }).success,
    ).toBe(false);
  });
});

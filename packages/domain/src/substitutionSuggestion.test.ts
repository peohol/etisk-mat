import { describe, expect, it } from "vitest";
import {
  buildSubstitutionFromSuggestion,
  SubstitutionSuggestion,
  SubstitutionSuggestionResult,
  substitutionSuggestionSchemaFor,
} from "./substitutionSuggestion";

/**
 * Et gyldig konvolutt-resultat: ett forslag for linje 0 (smør → olivenolje/rapsolje). Løst typet
 * (Record<string, unknown>) slik at de enkelte testene kan mutere felter; valideringen skjer i skjemaet.
 */
function validResult(): Record<string, unknown> {
  return {
    suggestions: [
      {
        recipeIngredientPosition: 0,
        alternatives: [
          { ingredientId: "ing-olivenolje", ratio: 1, note: "gir litt mer smak" },
          { ingredientId: "ing-rapsolje" },
        ],
        rationale: "for en plantebasert variant",
        confidence: 0.6,
      },
    ],
    status: "needs_review",
  };
}

function suggestionAt(result: Record<string, unknown>, index: number): Record<string, unknown> {
  return (result.suggestions as Record<string, unknown>[])[index]!;
}

describe("SubstitutionSuggestionResult", () => {
  it("godtar et gyldig konvolutt-resultat (forslag + status)", () => {
    const parsed = SubstitutionSuggestionResult.parse(validResult());
    expect(parsed.suggestions).toHaveLength(1);
    expect(parsed.suggestions[0]?.alternatives).toHaveLength(2);
  });

  it("defaulter status til needs_review", () => {
    const { status: _status, ...rest } = validResult();
    const parsed = SubstitutionSuggestionResult.parse(rest);
    expect(parsed.status).toBe("needs_review");
  });

  it("avviser status 'published' (agent-vurdering)", () => {
    const result = SubstitutionSuggestionResult.safeParse({
      ...validResult(),
      status: "published",
    });
    expect(result.success).toBe(false);
  });

  it("krever minst ett forslag", () => {
    const result = SubstitutionSuggestionResult.safeParse({ ...validResult(), suggestions: [] });
    expect(result.success).toBe(false);
  });

  it("avviser dupliserte alternativer i ett forslag", () => {
    const result = validResult();
    suggestionAt(result, 0).alternatives = [
      { ingredientId: "ing-olivenolje" },
      { ingredientId: "ing-olivenolje" },
    ];
    expect(SubstitutionSuggestionResult.safeParse(result).success).toBe(false);
  });

  it("avviser to forslag for samme linje", () => {
    const result = validResult();
    result.suggestions = [
      { recipeIngredientPosition: 0, alternatives: [{ ingredientId: "ing-a" }], confidence: 0.5 },
      { recipeIngredientPosition: 0, alternatives: [{ ingredientId: "ing-b" }], confidence: 0.5 },
    ];
    expect(SubstitutionSuggestionResult.safeParse(result).success).toBe(false);
  });
});

describe("substitutionSuggestionSchemaFor", () => {
  // Linje 0 = smør, linje 1 = salt.
  const lineIngredientIds = ["ing-smor", "ing-salt"];
  const allowedAlternativeIds = ["ing-olivenolje", "ing-rapsolje"];

  it("godtar forslag bundet til gyldige linjer og tillatte erstatninger", () => {
    const schema = substitutionSuggestionSchemaFor(lineIngredientIds, allowedAlternativeIds);
    expect(schema.safeParse(validResult()).success).toBe(true);
  });

  it("avviser forslag på en linje utenfor oppskriften", () => {
    const result = validResult();
    suggestionAt(result, 0).recipeIngredientPosition = 9; // bare 2 linjer finnes
    const schema = substitutionSuggestionSchemaFor(lineIngredientIds, allowedAlternativeIds);
    expect(schema.safeParse(result).success).toBe(false);
  });

  it("avviser et alternativ som er samme ingrediens som linjen allerede bruker", () => {
    const result = validResult();
    // Linje 0 bruker ing-smor; å «erstatte» smør med smør er ingen substitusjon.
    suggestionAt(result, 0).alternatives = [{ ingredientId: "ing-smor" }];
    const schema = substitutionSuggestionSchemaFor(lineIngredientIds, allowedAlternativeIds);
    expect(schema.safeParse(result).success).toBe(false);
  });

  it("avviser et oppdiktet alternativ utenfor korpuset (LLM-output er ikke til å stole på)", () => {
    const result = validResult();
    suggestionAt(result, 0).alternatives = [{ ingredientId: "ing-finnes-ikke" }];
    const schema = substitutionSuggestionSchemaFor(lineIngredientIds, allowedAlternativeIds);
    expect(schema.safeParse(result).success).toBe(false);
  });

  it("håndhever IKKE korpus-medlemskap når allowedAlternativeIds utelates", () => {
    const result = validResult();
    suggestionAt(result, 0).alternatives = [{ ingredientId: "ing-hva-som-helst" }];
    const schema = substitutionSuggestionSchemaFor(lineIngredientIds);
    expect(schema.safeParse(result).success).toBe(true);
  });
});

describe("buildSubstitutionFromSuggestion", () => {
  const suggestion: SubstitutionSuggestion = SubstitutionSuggestion.parse({
    recipeIngredientPosition: 0,
    alternatives: [
      { ingredientId: "ing-olivenolje", ratio: 1, note: "gir litt mer smak" },
      { ingredientId: "ing-rapsolje" },
    ],
    rationale: "for en plantebasert variant",
    confidence: 0.6,
  });

  const ctx = {
    id: "sub-1",
    recipeId: "recipe-eggerore",
    sourceId: "src-1",
    now: "2026-06-28T00:00:00.000Z",
    provenanceRunId: "run-1",
    sourceTitle: "Admin-bekreftet kilde",
    sourceUrl: "https://example.com/kilde",
  };

  it("bygger en validert, sporbar substitusjon fra et godkjent forslag", () => {
    const substitution = buildSubstitutionFromSuggestion(suggestion, ctx);
    expect(substitution.recipeId).toBe("recipe-eggerore");
    expect(substitution.recipeIngredientPosition).toBe(0);
    expect(substitution.alternatives).toHaveLength(2);
    expect(substitution.alternatives[0]?.ingredientId).toBe("ing-olivenolje");
    expect(substitution.rationale).toBe("for en plantebasert variant");
    // Review fester en ekte kilde; agenten har ingen egen.
    expect(substitution.source.sourceType).toBe("manual_entry");
    expect(substitution.source.title).toBe("Admin-bekreftet kilde");
    // Sporbar tilbake til agent-kjøringen.
    expect(substitution.provenanceRunId).toBe("run-1");
    // Går videre i review-flyten, ikke publisert/eksempel.
    expect(substitution.status).toBe("draft");
    expect(substitution.isExampleData).toBe(false);
    expect(substitution.confidence).toBe(0.6);
  });

  it("kan overstyre confidence ved godkjenning", () => {
    const substitution = buildSubstitutionFromSuggestion(suggestion, { ...ctx, confidence: 0.9 });
    expect(substitution.confidence).toBe(0.9);
  });

  it("avviser en ugyldig kilde-URL (sikkerhetsgate)", () => {
    expect(() =>
      buildSubstitutionFromSuggestion(suggestion, {
        ...ctx,
        sourceUrl: "javascript:alert(1)",
      }),
    ).toThrow();
  });
});

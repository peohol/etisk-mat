import { describe, expect, it } from "vitest";
import {
  buildIngredientSubstitution,
  IngredientSubstitution,
  SubstitutionAlternative,
} from "./ingredientSubstitution";

const source = {
  id: "src-sub-1",
  sourceType: "manual_entry" as const,
  title: "Redaksjonell substitusjon",
  retrievedAt: "2026-06-28T10:00:00Z",
};

const base = {
  id: "sub-1",
  recipeId: "recipe-kake",
  recipeIngredientPosition: 3,
  alternatives: [{ ingredientId: "ing-olivenolje" }],
  confidence: 0.7,
  source,
  createdAt: "2026-06-28T10:00:00Z",
  updatedAt: "2026-06-28T10:00:00Z",
};

describe("IngredientSubstitution", () => {
  it("parser en minimal substitusjon og setter standardverdier", () => {
    const substitution = IngredientSubstitution.parse(base);
    expect(substitution.status).toBe("draft");
    expect(substitution.isExampleData).toBe(false);
    expect(substitution.alternatives).toHaveLength(1);
  });

  it("godtar flere prioriterte alternativer med mengdeforhold og notat", () => {
    const substitution = IngredientSubstitution.parse({
      ...base,
      alternatives: [
        { ingredientId: "ing-olivenolje", ratio: 0.8, note: "gir litt fastere resultat" },
        { ingredientId: "ing-kokosolje" },
      ],
    });
    expect(substitution.alternatives[0]?.ratio).toBe(0.8);
    expect(substitution.alternatives[1]?.note).toBeUndefined();
  });

  it("krever minst ett alternativ", () => {
    expect(() => IngredientSubstitution.parse({ ...base, alternatives: [] })).toThrow();
  });

  it("avviser duplikat erstatnings-ingrediens", () => {
    expect(() =>
      IngredientSubstitution.parse({
        ...base,
        alternatives: [{ ingredientId: "ing-olivenolje" }, { ingredientId: "ing-olivenolje" }],
      }),
    ).toThrow();
  });

  it("avviser confidence utenfor [0, 1]", () => {
    expect(() => IngredientSubstitution.parse({ ...base, confidence: 1.5 })).toThrow();
    expect(() => IngredientSubstitution.parse({ ...base, confidence: -0.1 })).toThrow();
  });

  it("krever kilde (provenance)", () => {
    const { source: _omit, ...withoutSource } = base;
    expect(() => IngredientSubstitution.parse(withoutSource)).toThrow();
  });

  it("avviser negativ eller ikke-heltallig linjeposisjon", () => {
    expect(() => IngredientSubstitution.parse({ ...base, recipeIngredientPosition: -1 })).toThrow();
    expect(() =>
      IngredientSubstitution.parse({ ...base, recipeIngredientPosition: 1.5 }),
    ).toThrow();
  });

  it("godtar eksempeldata som draft, men ikke som published", () => {
    expect(() =>
      IngredientSubstitution.parse({ ...base, isExampleData: true, status: "draft" }),
    ).not.toThrow();
    expect(() =>
      IngredientSubstitution.parse({ ...base, isExampleData: true, status: "published" }),
    ).toThrow();
  });
});

describe("SubstitutionAlternative", () => {
  it("avviser ikke-positivt mengdeforhold", () => {
    expect(() =>
      SubstitutionAlternative.parse({ ingredientId: "ing-olivenolje", ratio: 0 }),
    ).toThrow();
  });

  it("avviser tomt notat", () => {
    expect(() =>
      SubstitutionAlternative.parse({ ingredientId: "ing-olivenolje", note: "" }),
    ).toThrow();
  });
});

describe("buildIngredientSubstitution", () => {
  const ctx = { id: "sub-1", sourceId: "src-1", now: "2026-06-28T10:00:00Z" };
  const input = {
    recipeId: "recipe-kake",
    recipeIngredientPosition: 3,
    alternatives: [{ ingredientId: "ing-olivenolje", ratio: 0.8 }],
    rationale: "  for en melkefri variant  ",
    confidence: 0.7,
    sourceTitle: "Redaksjonell vurdering",
    sourceUrl: "https://example.org/kilde",
  };

  it("bygger en gyldig, ikke-publisert substitusjon med manual_entry-kilde", () => {
    const substitution = buildIngredientSubstitution(input, ctx);
    expect(substitution.id).toBe("sub-1");
    expect(substitution.source.id).toBe("src-1");
    expect(substitution.source.sourceType).toBe("manual_entry");
    expect(substitution.source.url).toBe("https://example.org/kilde");
    expect(substitution.status).toBe("draft");
    expect(substitution.isExampleData).toBe(false);
    // Rationale trimmes.
    expect(substitution.rationale).toBe("for en melkefri variant");
  });

  it("utelater tom URL/rationale i stedet for å sette tomme strenger", () => {
    const substitution = buildIngredientSubstitution(
      { ...input, rationale: "   ", sourceUrl: "  " },
      ctx,
    );
    expect(substitution.rationale).toBeUndefined();
    expect(substitution.source.url).toBeUndefined();
  });

  it("avviser ugyldig URL (ikke http(s))", () => {
    expect(() =>
      buildIngredientSubstitution({ ...input, sourceUrl: "javascript:alert(1)" }, ctx),
    ).toThrow();
  });

  it("avviser confidence utenfor [0,1] og tomt alternativsett", () => {
    expect(() => buildIngredientSubstitution({ ...input, confidence: 2 }, ctx)).toThrow();
    expect(() => buildIngredientSubstitution({ ...input, alternatives: [] }, ctx)).toThrow();
  });
});

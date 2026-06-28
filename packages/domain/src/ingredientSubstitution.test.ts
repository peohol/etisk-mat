import { describe, expect, it } from "vitest";
import { IngredientSubstitution, SubstitutionAlternative } from "./ingredientSubstitution";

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

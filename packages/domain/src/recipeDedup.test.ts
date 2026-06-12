import { describe, expect, it } from "vitest";
import { normalizeSourceUrlKey, normalizeTitleKey } from "./candidateFingerprint";
import { RecipeDedupDecision } from "./recipeDedup";

describe("candidateFingerprint", () => {
  it("normaliserer URL-er til samme nøkkel uavhengig av www/protokoll/query/skråstrek", () => {
    const expected = "url:example.com/oppskrift/linsegryte";
    expect(normalizeSourceUrlKey("https://www.Example.com/oppskrift/Linsegryte/")).toBe(expected);
    expect(normalizeSourceUrlKey("http://example.com/oppskrift/linsegryte?utm=x#topp")).toBe(
      expected,
    );
  });

  it("skiller ulike sider på samme domene", () => {
    expect(normalizeSourceUrlKey("https://example.com/a")).not.toBe(
      normalizeSourceUrlKey("https://example.com/b"),
    );
  });

  it("normaliserer titler (tegnsetting, store bokstaver, æøå beholdes)", () => {
    expect(normalizeTitleKey("  Linsegryte – med gulrot!  ")).toBe(
      "tittel:linsegryte med gulrot",
    );
    expect(normalizeTitleKey("BLÅBÆRPAI")).toBe("tittel:blåbærpai");
  });
});

describe("RecipeDedupDecision", () => {
  const base = { reasoning: "Samme hovedingredienser og format.", confidence: 0.9 };

  it("duplicate krever duplicateOfRecipeId; unique skal ikke ha det", () => {
    expect(RecipeDedupDecision.safeParse({ ...base, decision: "duplicate" }).success).toBe(false);
    expect(
      RecipeDedupDecision.safeParse({
        ...base,
        decision: "duplicate",
        duplicateOfRecipeId: "recipe-linsegryte",
      }).success,
    ).toBe(true);
    expect(
      RecipeDedupDecision.safeParse({
        ...base,
        decision: "unique",
        duplicateOfRecipeId: "recipe-linsegryte",
      }).success,
    ).toBe(false);
    expect(RecipeDedupDecision.safeParse({ ...base, decision: "unique" }).success).toBe(true);
  });
});

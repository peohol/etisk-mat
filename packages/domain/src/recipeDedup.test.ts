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

  it("beholder identifiserende query-parametre (Codex P2: /oppskrift?id=123 ≠ ?id=456)", () => {
    expect(normalizeSourceUrlKey("https://example.com/oppskrift?id=123")).not.toBe(
      normalizeSourceUrlKey("https://example.com/oppskrift?id=456"),
    );
    expect(normalizeSourceUrlKey("https://example.com/oppskrift?id=123")).toBe(
      "url:example.com/oppskrift?id=123",
    );
  });

  it("stripper kun sporingsparametre og normaliserer parameterrekkefølgen", () => {
    expect(
      normalizeSourceUrlKey(
        "https://example.com/oppskrift?utm_source=nyhetsbrev&id=123&fbclid=xyz",
      ),
    ).toBe("url:example.com/oppskrift?id=123");
    expect(normalizeSourceUrlKey("https://example.com/sok?b=2&a=1")).toBe(
      normalizeSourceUrlKey("https://example.com/sok?a=1&b=2"),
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

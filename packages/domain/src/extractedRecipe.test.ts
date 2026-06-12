import { describe, expect, it } from "vitest";
import { ExtractedRecipe } from "./extractedRecipe";

const valid = {
  title: "Red Lentil Stew",
  language: "en",
  ingredientLines: ["1 cup red lentils", "2 carrots, diced"],
  steps: ["Rinse the lentils.", "Simmer for 20 minutes."],
  servings: 4,
  sourceUrl: "https://example.com/red-lentil-stew",
};

describe("ExtractedRecipe", () => {
  it("validerer et kilde-tro ekstrakt", () => {
    const parsed = ExtractedRecipe.parse(valid);
    expect(parsed.language).toBe("en");
    expect(parsed.ingredientLines).toHaveLength(2);
  });

  it("krever minst én ingredienslinje og ett trinn", () => {
    expect(ExtractedRecipe.safeParse({ ...valid, ingredientLines: [] }).success).toBe(false);
    expect(ExtractedRecipe.safeParse({ ...valid, steps: [] }).success).toBe(false);
  });

  it("krever gyldig kilde-URL (provenance)", () => {
    expect(ExtractedRecipe.safeParse({ ...valid, sourceUrl: "ikke-en-url" }).success).toBe(false);
    const { sourceUrl: _omit, ...withoutUrl } = valid;
    expect(ExtractedRecipe.safeParse(withoutUrl).success).toBe(false);
  });
});

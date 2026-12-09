import { describe, expect, it } from "vitest";
import { ExtractedRecipe, noRecipeFoundReason } from "./extractedRecipe";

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

  it("avviser ikke-http(s)-skjemaer i sourceUrl (javascript:/data:) – lenke-injeksjon", () => {
    expect(ExtractedRecipe.safeParse({ ...valid, sourceUrl: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(
      ExtractedRecipe.safeParse({ ...valid, sourceUrl: "data:text/html,<script>" }).success,
    ).toBe(false);
  });

  it("godtar seksjonsinndelt ingrediensliste som flater ut til ingredientLines (ADR 0054)", () => {
    const parsed = ExtractedRecipe.parse({
      ...valid,
      ingredientLines: ["1 cup red lentils", "2 carrots, diced", "salt to taste"],
      ingredientSections: [
        { name: "Stew", lines: ["1 cup red lentils", "2 carrots, diced"] },
        { name: "Seasoning", lines: ["salt to taste"] },
      ],
    });
    expect(parsed.ingredientSections).toHaveLength(2);
    expect(parsed.ingredientSections?.[0]?.name).toBe("Stew");
  });

  it("godtar en innledende seksjon uten navn (linjer før første overskrift)", () => {
    const parsed = ExtractedRecipe.parse({
      ...valid,
      ingredientSections: [
        { lines: ["1 cup red lentils"] },
        { name: "Topping", lines: ["2 carrots, diced"] },
      ],
    });
    expect(parsed.ingredientSections?.[0]?.name).toBeUndefined();
  });

  it("avviser seksjoner som ikke flater ut til nøyaktig ingredientLines", () => {
    // Manglende linje.
    expect(
      ExtractedRecipe.safeParse({
        ...valid,
        ingredientSections: [{ name: "Stew", lines: ["1 cup red lentils"] }],
      }).success,
    ).toBe(false);
    // Feil rekkefølge.
    expect(
      ExtractedRecipe.safeParse({
        ...valid,
        ingredientSections: [{ name: "Stew", lines: ["2 carrots, diced", "1 cup red lentils"] }],
      }).success,
    ).toBe(false);
  });
});

describe("noRecipeFoundReason (nødutgang, ADR 0134)", () => {
  it("gjenkjenner det dokumenterte nødutgangssvaret og returnerer begrunnelsen", () => {
    expect(noRecipeFoundReason(JSON.stringify({ error: "ingen komplett oppskrift funnet" }))).toBe(
      "ingen komplett oppskrift funnet",
    );
  });

  it("returnerer undefined for et gyldig ekstrakt (ikke en nødutgang)", () => {
    expect(noRecipeFoundReason(JSON.stringify(valid))).toBeUndefined();
  });

  it("returnerer undefined for et delvis svar med error + oppskriftsfelt (strict)", () => {
    expect(
      noRecipeFoundReason(JSON.stringify({ error: "noe gikk galt", title: "Halv" })),
    ).toBeUndefined();
  });

  it("returnerer undefined for et URELATERT modell-/verktøyfeil-svar (Codex P2)", () => {
    // Et JSON-feilsvar av en ANNEN grunn skal IKKE bli en terminal not_a_recipe-forkastning.
    expect(noRecipeFoundReason(JSON.stringify({ error: "kunne ikke lese siden" }))).toBeUndefined();
    expect(noRecipeFoundReason(JSON.stringify({ error: "rate limited" }))).toBeUndefined();
  });

  it("tolererer trivielle varianter av den dokumenterte meldingen (whitespace/store bokstaver)", () => {
    expect(
      noRecipeFoundReason(JSON.stringify({ error: "  Ingen komplett oppskrift funnet " })),
    ).toBe("  Ingen komplett oppskrift funnet ");
  });

  it("returnerer undefined for ugyldig JSON eller tomt error-felt", () => {
    expect(noRecipeFoundReason("{ikke gyldig json")).toBeUndefined();
    expect(noRecipeFoundReason(JSON.stringify({ error: "" }))).toBeUndefined();
  });
});

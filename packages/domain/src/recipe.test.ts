import { describe, expect, it } from "vitest";
import { Recipe, RecipeIngredient } from "./recipe";

const validRecipe = {
  id: "recipe-test",
  title: "Testoppskrift",
  slug: "testoppskrift",
  servings: 2,
  ingredients: [
    {
      ingredientId: "ing-1",
      displayQuantity: 100,
      displayUnit: "g",
      canonicalQuantity: 100,
      canonicalUnit: "g",
    },
  ],
  steps: ["Bland alt sammen."],
  source: {
    id: "src-1",
    sourceType: "manual_entry",
    title: "Testkilde",
    retrievedAt: "2026-06-01T00:00:00.000Z",
  },
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

describe("Recipe-skjema", () => {
  it("godtar en gyldig oppskrift med kilde", () => {
    const parsed = Recipe.parse(validRecipe);
    expect(parsed.source.title).toBe("Testkilde");
    // Defaults skal fylles inn.
    expect(parsed.scores).toEqual([]);
    expect(parsed.tags).toEqual([]);
  });

  it("godtar valgfrie strukturerte steg (ADR 0026/0104) og fyller stegenes defaults", () => {
    const parsed = Recipe.parse({
      ...validRecipe,
      structuredSteps: [
        { id: "step-1", order: 0, kind: "prep", text: "Hakk løken." },
        { id: "step-2", order: 1, kind: "cook", text: "Stek løken.", equipment: ["Stekepanne"] },
      ],
    });
    expect(parsed.structuredSteps).toHaveLength(2);
    expect(parsed.structuredSteps?.[0]?.kind).toBe("prep");
    // RecipeStep-defaults skal fylles inn.
    expect(parsed.structuredSteps?.[0]?.ingredientRefs).toEqual([]);
    expect(parsed.structuredSteps?.[1]?.equipment).toEqual(["Stekepanne"]);
  });

  it("er gyldig uten strukturerte steg (bakoverkompatibelt)", () => {
    expect(Recipe.parse(validRecipe).structuredSteps).toBeUndefined();
  });

  it("godtar valgfri externalId (ADR 0144) og er udefinert når den utelates", () => {
    expect(Recipe.parse(validRecipe).externalId).toBeUndefined();
    expect(Recipe.parse({ ...validRecipe, externalId: "recipe-eggerore" }).externalId).toBe(
      "recipe-eggerore",
    );
  });

  it("avviser et tomt strukturert steg-array (meningsløst – skal være undefined eller ikke-tomt)", () => {
    expect(() => Recipe.parse({ ...validRecipe, structuredSteps: [] })).toThrow();
  });

  it("avviser oppskrift uten kilde (provenance er påkrevd)", () => {
    const withoutSource: Record<string, unknown> = { ...validRecipe };
    delete withoutSource.source;
    expect(() => Recipe.parse(withoutSource)).toThrow();
  });

  it("avviser ikke-tillatt visningsenhet", () => {
    const bad = {
      ...validRecipe,
      ingredients: [
        {
          ingredientId: "ing-1",
          displayQuantity: 1,
          displayUnit: "dl",
          canonicalQuantity: 100,
          canonicalUnit: "ml",
        },
      ],
    };
    expect(() => Recipe.parse(bad)).toThrow();
  });
});

describe("RecipeIngredient – mengdekonsistens", () => {
  const base = {
    ingredientId: "ing-1",
    displayQuantity: 2,
    displayUnit: "ss",
    canonicalQuantity: 30,
    canonicalUnit: "ml",
  };

  it("godtar konsistente mengder (ss → ml)", () => {
    expect(() => RecipeIngredient.parse(base)).not.toThrow();
  });

  it("avviser inkonsistent kanonisk mengde når grunnlag finnes", () => {
    expect(() => RecipeIngredient.parse({ ...base, canonicalQuantity: 10 })).toThrow();
  });

  it("avviser feil kanonisk enhet når grunnlag finnes", () => {
    expect(() => RecipeIngredient.parse({ ...base, canonicalUnit: "g" })).toThrow();
  });

  it("godtar parser-feltene form/condition/isGarnish, og utelater dem som default (ADR 0052)", () => {
    const parsed = RecipeIngredient.parse({
      ...base,
      form: "finhakket",
      condition: "rå",
      isGarnish: true,
    });
    expect(parsed.form).toBe("finhakket");
    expect(parsed.condition).toBe("rå");
    expect(parsed.isGarnish).toBe(true);

    const without = RecipeIngredient.parse(base);
    expect(without.form).toBeUndefined();
    expect(without.isGarnish).toBeUndefined();
  });

  it("godtar stk med eksplisitt kanonisk mengde (ingen deterministisk sjekk)", () => {
    const parsed = RecipeIngredient.parse({
      ingredientId: "ing-egg",
      displayQuantity: 2,
      displayUnit: "stk",
      canonicalQuantity: 120,
      canonicalUnit: "g",
    });
    expect(parsed.displayUnit).toBe("stk");
    expect(parsed.canonicalQuantity).toBe(120);
  });

  it("godtar stk UTEN kanonisk masse (telt råvare uten standardvekt, ADR 0029)", () => {
    const parsed = RecipeIngredient.parse({
      ingredientId: "ing-kardemommekapsel",
      displayQuantity: 3,
      displayUnit: "stk",
      note: "bruk frøene",
    });
    expect(parsed.displayUnit).toBe("stk");
    expect(parsed.canonicalQuantity).toBeUndefined();
    expect(parsed.canonicalUnit).toBeUndefined();
  });

  it("avviser stk med bare én av kanonisk mengde/enhet (må oppgis samlet)", () => {
    expect(() =>
      RecipeIngredient.parse({
        ingredientId: "ing-egg",
        displayQuantity: 2,
        displayUnit: "stk",
        canonicalQuantity: 120,
      }),
    ).toThrow();
    expect(() =>
      RecipeIngredient.parse({
        ingredientId: "ing-egg",
        displayQuantity: 2,
        displayUnit: "stk",
        canonicalUnit: "g",
      }),
    ).toThrow();
  });

  it("krever fortsatt kanonisk masse for deterministiske enheter (g/ml/ts/ss)", () => {
    expect(() =>
      RecipeIngredient.parse({ ingredientId: "ing-1", displayQuantity: 100, displayUnit: "g" }),
    ).toThrow();
  });

  it("godtar countedUnit på en stk-linje (telt delenhet som «fedd», ADR 0099)", () => {
    const parsed = RecipeIngredient.parse({
      ingredientId: "ing-hvitlok",
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
      canonicalQuantity: 6,
      canonicalUnit: "g",
    });
    expect(parsed.countedUnit).toBe("fedd");
    expect(parsed.canonicalQuantity).toBe(6);
  });

  it("avviser countedUnit på en ikke-stk-linje (ADR 0099)", () => {
    expect(() => RecipeIngredient.parse({ ...base, countedUnit: "fedd" })).toThrow();
  });
});

describe("RecipeIngredient – underoppskrift-referanse (ADR 0120)", () => {
  const base = {
    ingredientId: "ing-pico-de-gallo",
    displayQuantity: 200,
    displayUnit: "g",
    canonicalQuantity: 200,
    canonicalUnit: "g",
  };

  it("godtar en linje med subRecipeId sammen med mengde (additivt felt)", () => {
    const parsed = RecipeIngredient.parse({ ...base, subRecipeId: "recipe-pico-de-gallo" });
    expect(parsed.subRecipeId).toBe("recipe-pico-de-gallo");
    // ingredientId beholdes som visnings-/plassholderidentitet.
    expect(parsed.ingredientId).toBe("ing-pico-de-gallo");
    expect(parsed.canonicalQuantity).toBe(200);
  });

  it("utelater subRecipeId som default når feltet ikke er oppgitt (bakoverkompatibelt)", () => {
    expect(RecipeIngredient.parse(base).subRecipeId).toBeUndefined();
  });

  it("avviser en tom subRecipeId (Id krever ikke-tom streng)", () => {
    expect(() => RecipeIngredient.parse({ ...base, subRecipeId: "" })).toThrow();
  });
});

describe("RecipeIngredient – uspesifisert mengde og seksjoner (ADR 0054)", () => {
  it("godtar en uspesifisert linje uten mengdefelter, med doseringshint i note", () => {
    const parsed = RecipeIngredient.parse({
      ingredientId: "ing-basilikum",
      unspecifiedQuantity: true,
      note: "masse",
    });
    expect(parsed.unspecifiedQuantity).toBe(true);
    expect(parsed.displayQuantity).toBeUndefined();
    expect(parsed.displayUnit).toBeUndefined();
    expect(parsed.canonicalQuantity).toBeUndefined();
  });

  it("avviser uspesifisert linje som likevel oppgir mengdefelter", () => {
    expect(() =>
      RecipeIngredient.parse({
        ingredientId: "ing-basilikum",
        unspecifiedQuantity: true,
        displayQuantity: 10,
        displayUnit: "g",
      }),
    ).toThrow();
    expect(() =>
      RecipeIngredient.parse({
        ingredientId: "ing-basilikum",
        unspecifiedQuantity: true,
        canonicalQuantity: 10,
        canonicalUnit: "g",
      }),
    ).toThrow();
  });

  it("avviser manglende mengde UTEN unspecifiedQuantity (glemt mengde ≠ uspesifisert)", () => {
    expect(() => RecipeIngredient.parse({ ingredientId: "ing-salt" })).toThrow();
    expect(() =>
      RecipeIngredient.parse({ ingredientId: "ing-salt", displayQuantity: 1 }),
    ).toThrow();
    expect(() => RecipeIngredient.parse({ ingredientId: "ing-salt", displayUnit: "g" })).toThrow();
  });

  it("avviser unspecifiedQuantity: false (markøren er enten satt eller utelatt)", () => {
    expect(() =>
      RecipeIngredient.parse({
        ingredientId: "ing-1",
        unspecifiedQuantity: false,
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      }),
    ).toThrow();
  });

  it("godtar seksjonsnavn på både mengdebestemte og uspesifiserte linjer", () => {
    const withQuantity = RecipeIngredient.parse({
      ingredientId: "ing-tomat",
      displayQuantity: 400,
      displayUnit: "g",
      canonicalQuantity: 400,
      canonicalUnit: "g",
      section: "Tomatsaus",
    });
    expect(withQuantity.section).toBe("Tomatsaus");

    const unspecified = RecipeIngredient.parse({
      ingredientId: "ing-lasagneplater",
      unspecifiedQuantity: true,
      section: "Montering",
    });
    expect(unspecified.section).toBe("Montering");
  });
});

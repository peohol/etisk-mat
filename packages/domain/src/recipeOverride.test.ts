import { describe, expect, it } from "vitest";
import { RecipeOverride } from "./recipeOverride";

/** En gyldig RecipeIngredient (g har deterministisk omregning → kanonisk mengde/enhet kreves). */
const line = (ingredientId: string, grams: number) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g" as const,
  canonicalQuantity: grams,
  canonicalUnit: "g" as const,
});

describe("RecipeOverride-skjema", () => {
  it("godtar et overlegg med gyldige ingredienslinjer", () => {
    const parsed = RecipeOverride.parse({
      recipeId: "recipe-eggerore",
      ingredients: [line("ing-egg", 150)],
      updatedBy: "admin@etiskmat.no",
    });
    expect(parsed.ingredients).toHaveLength(1);
    expect(parsed.updatedBy).toBe("admin@etiskmat.no");
  });

  it("updatedBy er valgfri", () => {
    const parsed = RecipeOverride.parse({
      recipeId: "recipe-eggerore",
      ingredients: [line("ing-egg", 150)],
    });
    expect(parsed.updatedBy).toBeUndefined();
  });

  it("krever minst én ingrediens", () => {
    expect(() => RecipeOverride.parse({ recipeId: "recipe-x", ingredients: [] })).toThrow();
  });

  it("avviser en ugyldig ingredienslinje (RecipeIngredient-invariant arves)", () => {
    expect(() =>
      RecipeOverride.parse({
        recipeId: "recipe-x",
        // g uten kanonisk mengde/enhet bryter omregningskravet.
        ingredients: [{ ingredientId: "ing-egg", displayQuantity: 100, displayUnit: "g" }],
      }),
    ).toThrow();
  });
});

/** Et minimalt gyldig strukturert steg (ADR 0104) for presentasjonstestene. */
const step = (order: number, refs: number[] = []) => ({
  id: `step-${order}`,
  order,
  kind: "cook" as const,
  text: `Steg ${order}`,
  ingredientRefs: refs.map((position) => ({ recipeIngredientPosition: position })),
});

describe("RecipeOverride med presentasjon (ADR 0152)", () => {
  it("godtar overstyrte steg, utstyr og detaljer", () => {
    const parsed = RecipeOverride.parse({
      recipeId: "recipe-eggerore",
      ingredients: [line("ing-egg", 150), line("ing-smor", 20)],
      presentation: {
        structuredSteps: [step(0, [0, 1])],
        equipment: ["stekepanne", "visp"],
        details: { title: "Bedre eggerøre", servings: 4 },
      },
    });
    expect(parsed.presentation?.structuredSteps).toHaveLength(1);
    expect(parsed.presentation?.equipment).toEqual(["stekepanne", "visp"]);
    expect(parsed.presentation?.details?.servings).toBe(4);
  });

  it("avviser steg-referanser til ingredienslinjer som ikke finnes i overlegget", () => {
    expect(() =>
      RecipeOverride.parse({
        recipeId: "recipe-eggerore",
        ingredients: [line("ing-egg", 150)],
        presentation: { structuredSteps: [step(0, [1])] },
      }),
    ).toThrow(/ingredienslinje 1/);
  });

  it("avviser et tomt presentasjonsoverlegg (minst ett felt må overstyres)", () => {
    expect(() =>
      RecipeOverride.parse({
        recipeId: "recipe-eggerore",
        ingredients: [line("ing-egg", 150)],
        presentation: {},
      }),
    ).toThrow(/minst ett felt/);
  });

  it("tillater tom utstyrsliste (= alt utstyr fjernet) men ikke tomme utstyrsnavn", () => {
    const parsed = RecipeOverride.parse({
      recipeId: "recipe-eggerore",
      ingredients: [line("ing-egg", 150)],
      presentation: { equipment: [] },
    });
    expect(parsed.presentation?.equipment).toEqual([]);
    expect(() =>
      RecipeOverride.parse({
        recipeId: "recipe-eggerore",
        ingredients: [line("ing-egg", 150)],
        presentation: { equipment: [""] },
      }),
    ).toThrow();
  });
});

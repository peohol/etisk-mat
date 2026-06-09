import { describe, expect, it } from "vitest";
import { Ingredient, Recipe } from "@etisk-mat/domain";
import { buildGuidedSteps } from "./guidedSteps";

const TS = "2026-06-09T00:00:00.000Z";

function ingredient(id: string, name: string): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: name,
    slug: id,
    category: "annet",
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

const recipe = Recipe.parse({
  id: "recipe-test",
  title: "Testgryte",
  slug: "testgryte",
  servings: 2,
  ingredients: [
    { ingredientId: "ing-lok", displayQuantity: 100, displayUnit: "g", canonicalQuantity: 100, canonicalUnit: "g" },
    { ingredientId: "ing-vann", displayQuantity: 200, displayUnit: "ml", canonicalQuantity: 200, canonicalUnit: "ml", note: "lunkent" },
  ],
  steps: [
    "Sett ovnen på 225 °C varmluft.",
    "Hakk løken og legg i en skål.",
    "Stek løken på middels varme i 3 minutter.",
    "Sett formen i ovnen i 40 minutter.",
  ],
  source: { id: "src-test", sourceType: "manual_entry", title: "Test", retrievedAt: TS },
  isExampleData: true,
  createdAt: TS,
  updatedAt: TS,
});

const ingredientsById = new Map<string, Ingredient>([
  ["ing-lok", ingredient("ing-lok", "Løk")],
  ["ing-vann", ingredient("ing-vann", "Vann")],
]);

describe("buildGuidedSteps", () => {
  const steps = buildGuidedSteps({ recipe, ingredientsById });

  it("legger mise en place (gather_ingredients) først med alle ingredienslinjene", () => {
    const [first] = steps;
    if (first === undefined) throw new Error("forventet minst ett steg");
    expect(first.kind).toBe("gather_ingredients");
    expect(first.ingredientRefs.map((ref) => ref.recipeIngredientPosition)).toEqual([0, 1]);
    expect(first.text).toContain("Løk");
    expect(first.text).toContain("Vann");
  });

  it("gir fortløpende order og ett steg per fremgangsmåte-linje + mise en place", () => {
    expect(steps).toHaveLength(recipe.steps.length + 1);
    expect(steps.map((step) => step.order)).toEqual([0, 1, 2, 3, 4]);
  });

  it("gjenkjenner timer fra «3 minutter» og «40 minutter»", () => {
    const stek = steps.find((step) => step.text.startsWith("Stek"));
    expect(stek?.timer?.durationSeconds).toBe(180);
    const ovn = steps.find((step) => step.text.startsWith("Sett formen"));
    expect(ovn?.timer?.durationSeconds).toBe(40 * 60);
  });

  it("klassifiserer steg-typer heuristisk", () => {
    const byText = (prefix: string) => steps.find((step) => step.text.startsWith(prefix))?.kind;
    expect(byText("Sett ovnen")).toBe("preheat");
    expect(byText("Hakk")).toBe("prep");
    expect(byText("Stek")).toBe("cook");
    expect(byText("Sett formen")).toBe("bake");
  });

  it("alle steg validerer mot RecipeStep-skjemaet (buildGuidedSteps kaster ikke)", () => {
    expect(() => buildGuidedSteps({ recipe, ingredientsById })).not.toThrow();
  });

  it("tolker norske desimal-varigheter riktig (1,5 time = 90 min, ikke 5 timer)", () => {
    const decimalRecipe = Recipe.parse({
      ...recipe,
      steps: ["La deigen heve i 1,5 time.", "La det stå i 0,5 time."],
    });
    const built = buildGuidedSteps({ recipe: decimalRecipe, ingredientsById });
    const heve = built.find((step) => step.text.includes("heve"));
    const sta = built.find((step) => step.text.includes("stå"));
    expect(heve?.timer?.durationSeconds).toBe(90 * 60);
    expect(sta?.timer?.durationSeconds).toBe(30 * 60);
  });
});

import { describe, expect, it } from "vitest";
import { RecipeStep, StepIngredientRef } from "./recipeStep";

describe("RecipeStep", () => {
  const base = { id: "step-1", order: 0, kind: "prep", text: "Hakk løken." };

  it("parser et minimalt steg og setter tomme standardlister", () => {
    const step = RecipeStep.parse(base);
    expect(step.ingredientRefs).toEqual([]);
    expect(step.equipment).toEqual([]);
    expect(step.dependsOn).toEqual([]);
    expect(step.timer).toBeUndefined();
  });

  it("godtar en parallell-timer med etikett", () => {
    const step = RecipeStep.parse({
      ...base,
      kind: "cook",
      text: "Stek løken på middels varme.",
      timer: { durationSeconds: 180, label: "Løk – steking" },
    });
    expect(step.timer?.durationSeconds).toBe(180);
    expect(step.timer?.optional).toBe(true);
  });

  it("avviser en ukjent steg-type", () => {
    expect(() => RecipeStep.parse({ ...base, kind: "flambé" })).toThrow();
  });

  it("krever ikke-tom instruksjonstekst", () => {
    expect(() => RecipeStep.parse({ ...base, text: "" })).toThrow();
  });
});

describe("StepIngredientRef", () => {
  it("godtar referanse uten mengde", () => {
    expect(() => StepIngredientRef.parse({ ingredientId: "ing-egg" })).not.toThrow();
  });

  it("godtar mengde + enhet sammen", () => {
    const ref = StepIngredientRef.parse({
      ingredientId: "ing-mel",
      displayQuantity: 150,
      displayUnit: "g",
    });
    expect(ref.displayQuantity).toBe(150);
  });

  it("avviser mengde uten enhet (og omvendt)", () => {
    expect(() => StepIngredientRef.parse({ ingredientId: "ing-mel", displayQuantity: 150 })).toThrow();
    expect(() => StepIngredientRef.parse({ ingredientId: "ing-mel", displayUnit: "g" })).toThrow();
  });
});

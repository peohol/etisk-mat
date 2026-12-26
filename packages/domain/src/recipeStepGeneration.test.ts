import { describe, expect, it } from "vitest";
import { RecipeStepGenerationResult, recipeStepGenerationSchemaFor } from "./recipeStepGeneration";

/**
 * Et gyldig konvolutt-resultat: mise en place + utstyr + ett tilberedingssteg, 0-basert order.
 * Returnerer løst typede felter (string/number) slik at de enkelte testene kan mutere `kind`/`order`
 * uten å kjempe mot literal-innsnevring; selve valideringen skjer i skjemaet (parse tar `unknown`).
 */
function validResult(): Record<string, unknown> {
  return {
    steps: [
      {
        id: "step-0",
        order: 0,
        kind: "gather_ingredients",
        text: "Finn frem alt.",
        ingredientRefs: [{ recipeIngredientPosition: 0 }, { recipeIngredientPosition: 1 }],
      },
      {
        id: "step-1",
        order: 1,
        kind: "gather_equipment",
        text: "Finn frem utstyr.",
        equipment: ["Kjele", "Kniv", "Skjærefjøl"],
      },
      { id: "step-2", order: 2, kind: "cook", text: "Kok i 10 minutter." },
    ],
    confidence: 0.6,
    status: "needs_review",
  };
}

/** Typesnarvei for å mutere et steg i et `validResult()`-objekt i testene under. */
function stepAt(result: Record<string, unknown>, index: number): Record<string, unknown> {
  return (result.steps as Record<string, unknown>[])[index]!;
}

describe("RecipeStepGenerationResult", () => {
  it("godtar et gyldig konvolutt-resultat (steg + confidence + status)", () => {
    const parsed = RecipeStepGenerationResult.parse(validResult());
    expect(parsed.steps).toHaveLength(3);
    expect(parsed.confidence).toBe(0.6);
    expect(parsed.status).toBe("needs_review");
  });

  it("defaulter status til needs_review når den utelates", () => {
    const { status: _drop, ...rest } = validResult();
    const parsed = RecipeStepGenerationResult.parse(rest);
    expect(parsed.status).toBe("needs_review");
  });

  it("avviser status 'published' (agent-vurdering, ikke kildefakta)", () => {
    const result = RecipeStepGenerationResult.safeParse({ ...validResult(), status: "published" });
    expect(result.success).toBe(false);
  });

  it("avviser order som ikke er 0-basert og fortløpende", () => {
    const broken = validResult();
    stepAt(broken, 2).order = 5; // hull: 0,1,5
    const result = RecipeStepGenerationResult.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it("krever minst ett gather_equipment-steg (utstyrslista er påkrevd)", () => {
    const broken = validResult();
    stepAt(broken, 1).kind = "prep"; // ikke lenger gather_equipment
    const result = RecipeStepGenerationResult.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it("avviser et gather_equipment-steg uten faktisk utstyr (Codex P2)", () => {
    const broken = validResult();
    stepAt(broken, 1).equipment = []; // gather_equipment finnes, men uten utstyr ⇒ tom liste
    const result = RecipeStepGenerationResult.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it("avviser tom steg-liste", () => {
    const result = RecipeStepGenerationResult.safeParse({ ...validResult(), steps: [] });
    expect(result.success).toBe(false);
  });
});

describe("recipeStepGenerationSchemaFor (bundet til ingredienslinjer)", () => {
  it("godtar referanser innenfor antall linjer", () => {
    const result = recipeStepGenerationSchemaFor(2).safeParse(validResult());
    expect(result.success).toBe(true);
  });

  it("avviser en posisjonsreferanse utenfor området (steg refererer linje som ikke finnes)", () => {
    // Resultatet refererer posisjon 0 og 1, men oppskriften har bare 1 linje (gyldig: 0).
    const result = recipeStepGenerationSchemaFor(1).safeParse(validResult());
    expect(result.success).toBe(false);
  });

  it("avviser tider og nedtellinger oppskriften ikke oppgir (#689)", () => {
    const timed = (durationSeconds: number) => {
      const result = validResult();
      stepAt(result, 2).timer = { durationSeconds, label: "Koking" };
      return result;
    };
    const schema = recipeStepGenerationSchemaFor(2, ["Kok i 10 minutter."]);
    expect(schema.safeParse(timed(600)).success).toBe(true);
    expect(schema.safeParse(timed(900)).success).toBe(false);
    // Oppskriften sier bare «til de er møre»: da er også «10 minutter» i stegteksten funnet på.
    const untimed = recipeStepGenerationSchemaFor(2, ["Kok til de er møre."]);
    expect(untimed.safeParse(validResult()).success).toBe(false);
  });
});

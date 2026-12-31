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

  it("krever ikke «finn frem»-steg, for dem lager koden", () => {
    const { steps, ...rest } = validResult();
    const [, , cook] = steps as object[];
    const withoutGather = (equipment: string[]) => ({
      ...rest,
      steps: [{ ...cook, order: 0, equipment }],
    });
    expect(RecipeStepGenerationResult.safeParse(withoutGather(["Kjele"])).success).toBe(true);
    // Uten utstyr på noe steg blir oversikten tom.
    expect(RecipeStepGenerationResult.safeParse(withoutGather([])).success).toBe(false);
  });

  it("avviser tekst som omtaler maten som en beholder, og sier hvordan den skal skrives", () => {
    const result = validResult();
    stepAt(result, 2).text = "Ha innholdet i løkbollen i kjelen.";
    const parsed = recipeStepGenerationSchemaFor(2, undefined, ["Løk", "Vann"]).safeParse(result);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toContain("«innholdet i løkbollen»");
    expect(parsed.error?.issues[0]?.message).toContain("Tilsett løken");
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

  it("krever at det går frem om et tall følger porsjonene (#998)", () => {
    const check = (text: string, fixed?: string[]) => {
      const steps = (validResult().steps as object[]).map((step, index) =>
        index === 2 ? { ...step, text } : step,
      );
      return recipeStepGenerationSchemaFor(2, undefined, undefined, fixed).safeParse({
        ...validResult(),
        steps,
      });
    };
    for (const text of [
      "Kok opp 1,5 liter vann.",
      "Legg 4 skiver på fatet.",
      "Vend 3 ganger.",
      "Form boller på 1 ss.",
    ])
      expect(check(text).success, text).toBe(true);
    const unclear = check("Ha i de 3 siste.");
    expect(unclear.success).toBe(false);
    expect(unclear.error?.issues[0]?.message).toContain("tallet «3»");
    // Teksten i et godkjent utkast kan ikke agenten endre.
    expect(check("Ha i de 3 siste.", ["Finn frem alt."]).error?.issues[0]?.message).not.toContain(
      "tallet",
    );
  });

  it("krever teksten i et ferdig utkast ordrett", () => {
    const texts = RecipeStepGenerationResult.parse(validResult()).steps.map(({ text }) => text);
    const check = (fixed: string[]) =>
      recipeStepGenerationSchemaFor(2, undefined, undefined, fixed).safeParse(validResult())
        .success;
    expect(check(texts)).toBe(true);
    expect(check([...texts.slice(0, -1), "Server."])).toBe(false);
    expect(check(texts.slice(0, -1))).toBe(false);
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

  it("godtar summen av fremgangsmåtens tider i teksten, men aldri i en nedtelling", () => {
    const steps = ["Kok i 10 minutter.", "Kok videre i 8 minutter."];
    const schema = recipeStepGenerationSchemaFor(2, steps, undefined, undefined, steps);
    const summed = (over: object = {}) => {
      const result = validResult();
      Object.assign(stepAt(result, 2), { text: "Gryten trenger 18 minutter til sammen.", ...over });
      return schema.safeParse(result).success;
    };
    expect(summed()).toBe(true);
    expect(summed({ timer: { durationSeconds: 1080, label: "Koking" } })).toBe(false);
  });
});

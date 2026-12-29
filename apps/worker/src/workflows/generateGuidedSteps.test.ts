import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { generateGuidedSteps } from "./generateGuidedSteps";

const TS = "2026-06-13T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  recipeTitle: "Testgryte",
  ingredients: [
    {
      position: 0,
      name: "Løk",
      displayQuantity: 1,
      displayUnit: "stk",
      category: "grønnsak",
      note: "hakket",
    },
    { position: 1, name: "Salt", displayQuantity: 1, displayUnit: "ts", category: "krydder" },
  ],
  freeformSteps: ["Hakk løken.", "Stek i 3 minutter."],
};

/** Et gyldig konvolutt-svar med mise en place, utstyr og ett tilberedingssteg. */
function validResponse() {
  return {
    steps: [
      {
        id: "step-0",
        order: 0,
        kind: "gather_ingredients",
        text: "Finn frem løk og salt.",
        ingredientRefs: [{ recipeIngredientPosition: 0 }, { recipeIngredientPosition: 1 }],
      },
      {
        id: "step-1",
        order: 1,
        kind: "gather_equipment",
        text: "Finn frem utstyr.",
        equipment: ["Stekepanne", "Kniv", "Skjærefjøl", "Liten skål"],
      },
      {
        id: "step-2",
        order: 2,
        kind: "prep",
        text: "Hakk løken og ha den i en liten skål.",
        ingredientRefs: [{ recipeIngredientPosition: 0 }],
        equipment: ["Kniv", "Skjærefjøl", "Liten skål"],
      },
      { id: "step-3", order: 3, kind: "cook", text: "Stek løken i 3 minutter." },
    ],
    confidence: 0.55,
    status: "needs_review",
  };
}

describe("generateGuidedSteps (frakoblet)", () => {
  it("gyldig svar → succeeded med strukturerte steg", async () => {
    const client = createStubModelClient(() => JSON.stringify(validResponse()));
    const result = await generateGuidedSteps(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("guided_step_generation");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("guided-step-generation");
    expect(result.data?.steps).toHaveLength(4);
    expect(result.data?.steps.some((step) => step.kind === "gather_equipment")).toBe(true);
  });

  it("tekst som omtaler maten som en beholder → needs_review, med beskjed om hvordan den skal skrives", async () => {
    const response = validResponse();
    response.steps.at(-1)!.text = "Ha innholdet i skålen i kjelen.";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await generateGuidedSteps(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(JSON.stringify(result.run)).toContain("Skriv hva som brukes");
    expect(result.data).toBeUndefined();
  });

  it("posisjonsreferanse utenfor området → needs_review (bundet til oppskriftens linjer)", async () => {
    const response = validResponse();
    response.steps[0]!.ingredientRefs = [{ recipeIngredientPosition: 9 }]; // bare 2 linjer finnes
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await generateGuidedSteps(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await generateGuidedSteps(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

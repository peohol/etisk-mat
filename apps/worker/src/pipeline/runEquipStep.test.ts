import { describe, expect, it } from "vitest";
import { Ingredient, Recipe, RecipeCandidate } from "@etisk-mat/domain";
import { createStubModelClient, type ModelClient } from "@etisk-mat/agents";
import { recipeGuidedStepContext, runEquipStep } from "./steps";
import type { PipelineStores } from "./steps";

const TS = "2026-06-13T00:00:00.000Z";

function ingredient(id: string, name: string, category: string): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: name,
    slug: id.replace(/^ing-/, ""),
    category,
    evidenceIds: [],
    status: "needs_review",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

const INGREDIENTS = new Map<string, Ingredient>([
  ["ing-lok", ingredient("ing-lok", "Løk", "grønnsak")],
  ["ing-vann", ingredient("ing-vann", "Vann", "annet")],
]);

function stores(saved: { candidates: RecipeCandidate[] }): PipelineStores {
  let idCounter = 0;
  return {
    candidates: { save: (c) => (saved.candidates.push(c), Promise.resolve()) },
    rejected: { existsByFingerprint: () => Promise.resolve(false), save: () => Promise.resolve() },
    corpus: {
      hasFingerprint: () => Promise.resolve(false),
      findComparableRecipes: () => Promise.resolve([]),
    },
    ingredients: {
      listCanonical: () =>
        Promise.resolve(
          [...INGREDIENTS.values()].map((i) => ({ id: i.id, canonicalName: i.canonicalName })),
        ),
      saveDraft: () => Promise.resolve(),
      getById: (id) => Promise.resolve(INGREDIENTS.get(id)),
    },
    evidence: {
      nutritionFor: () => Promise.resolve([]),
      environmentFor: () => Promise.resolve([]),
      welfareFor: () => Promise.resolve([]),
    },
    now: () => new Date(TS),
    createId: () => `run-${(idCounter += 1)}`,
  };
}

function candidate(): RecipeCandidate {
  return RecipeCandidate.parse({
    id: "cand-1",
    status: "explained",
    sourceRecordId: "src-test",
    sourceUrl: "https://www.example.com/x",
    fingerprint: "url:example.com/x",
    recipeId: "recipe-test",
    provenanceRunIds: ["a", "b", "c", "d", "e"],
    discoveredAt: TS,
    statusChangedAt: TS,
  });
}

function recipe(): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Løkgryte",
    slug: "lokgryte",
    servings: 2,
    ingredients: [
      {
        ingredientId: "ing-lok",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
        note: "hakket",
      },
      {
        ingredientId: "ing-vann",
        displayQuantity: 200,
        displayUnit: "ml",
        canonicalQuantity: 200,
        canonicalUnit: "ml",
      },
    ],
    steps: ["Hakk løken.", "Stek løken i 3 minutter.", "Tilsett vann og kok opp."],
    source: { id: "srcmeta-test", sourceType: "manual_entry", title: "Testkilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  });
}

/** Et gyldig guided-step-svar med utstyr fordelt på flere steg (for å teste unionen). */
function guidedResponse(): string {
  return JSON.stringify({
    steps: [
      {
        id: "s-0",
        order: 0,
        kind: "gather_ingredients",
        text: "Finn frem løk og vann.",
        ingredientRefs: [{ recipeIngredientPosition: 0 }, { recipeIngredientPosition: 1 }],
      },
      {
        id: "s-1",
        order: 1,
        kind: "gather_equipment",
        text: "Finn frem utstyr.",
        equipment: ["Stekepanne", "Kniv", "Skjærefjøl", "Liten skål", "Målebeger"],
      },
      {
        id: "s-2",
        order: 2,
        kind: "prep",
        text: "Hakk løken og ha den i en liten skål.",
        ingredientRefs: [{ recipeIngredientPosition: 0 }],
        equipment: ["Kniv", "Skjærefjøl", "Liten skål"],
      },
      {
        id: "s-3",
        order: 3,
        kind: "cook",
        text: "Stek løken i 3 minutter.",
        equipment: ["Stekepanne"],
      },
    ],
    confidence: 0.5,
    status: "needs_review",
  });
}

describe("runEquipStep", () => {
  it("avanserer explained → equipped og utleder utstyrslista fra stegene", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const client: ModelClient = createStubModelClient(() => guidedResponse());
    const result = await runEquipStep(candidate(), recipe(), client, stores(saved));

    expect(result.outcome).toBe("advanced");
    expect(result.candidate.status).toBe("equipped");
    // Utstyrslista er unionen over alle steg, deduplisert og i rekkefølge.
    expect(result.data?.recipe.equipment).toEqual([
      "Kniv",
      "Skjærefjøl",
      "Liten skål",
      "Stekepanne",
      "Målebeger",
    ]);
    // «Finn frem»-stegene er kodens egne, uansett hva svaret hadde.
    expect(result.data?.result.steps[0]).toMatchObject({
      id: "gather-ingredients",
      text: "Finn frem ingrediensene.",
    });
    expect(result.data?.result.steps).toHaveLength(4);
    // De strukturerte stegene lagres nå AUTORITATIVT på oppskriften (ADR 0104), ikke bare forkastet.
    expect(result.data?.recipe.structuredSteps).toHaveLength(4);
    expect(result.data?.recipe.structuredSteps?.[3]?.equipment).toEqual(["Stekepanne"]);
    expect(result.run?.runType).toBe("guided_step_generation");
  });

  it("går videre uten rekkefølgen når den ikke henger sammen, og sier hva som var feil", async () => {
    const answer = JSON.parse(guidedResponse()) as { steps: Record<string, unknown>[] };
    const flow = { activeMinutes: { low: 1, high: 3 }, unattended: false, flexible: false };
    const run = async (dependsOn: unknown, over: object = {}) => {
      const steps = answer.steps.map((step) =>
        step.id === "s-3" ? { ...step, dependsOn, flow } : { ...step, flow, ...over },
      );
      const client = createStubModelClient(() => JSON.stringify({ ...answer, steps }));
      return runEquipStep(candidate(), recipe(), client, stores({ candidates: [] }));
    };

    const good = await run(["s-2"]);
    expect(good.data?.flowProblems).toEqual([]);
    expect(good.data?.recipe.structuredSteps?.[3]).toMatchObject({ dependsOn: ["s-2"], flow });

    for (const bad of [
      await run([]),
      await run(["s-2"], { flow: { activeMinutes: "litt" } }),
      // En id som ikke finnes, tas bort når stegene gjøres ferdige, men rekkefølgen skal ikke brukes uten den.
      await run(["s-2", "s-2x"]),
      // Feil form, også den som ligner på `after` i set-step-flow.
      await run(["s-2", 2]),
      await run("s-2"),
      await run(null),
    ]) {
      expect(bad.outcome).toBe("advanced");
      expect(bad.data?.flowProblems).not.toEqual([]);
      expect(bad.data?.recipe.structuredSteps?.some((step) => step.flow)).toBe(false);
    }
  });

  it("stopper når delene i stegene ikke blir hele mengden, og sier hvilken ingrediens det gjelder", async () => {
    const halfOnion = JSON.parse(guidedResponse()) as {
      steps: { id: string; ingredientRefs?: object[] }[];
    };
    const half = { recipeIngredientPosition: 0, displayQuantity: 50, displayUnit: "g" };
    const chop = halfOnion.steps.find(({ id }) => id === "s-2")!;
    const fry = halfOnion.steps.find(({ id }) => id === "s-3")!;
    chop.ingredientRefs = [half];
    const run = () => {
      const client = createStubModelClient(() => JSON.stringify(halfOnion));
      return runEquipStep(candidate(), recipe(), client, stores({ candidates: [] }));
    };
    const halted = await run();
    expect(halted.outcome).toBe("halted");
    expect(halted.candidate.lastError).toContain("50 g i «s-2», men ingredienslinjen har 100 g");
    // Den andre halvparten i steget etter: 50 + 50 er 100 g.
    fry.ingredientRefs = [half];
    expect((await run()).outcome).toBe("advanced");
  });

  it("stopper (halted) ved ugyldig svar uten å avansere", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    // Ingen steg har utstyr ⇒ valideringsfeil ⇒ ingen data.
    const client: ModelClient = createStubModelClient(() =>
      JSON.stringify({
        steps: [{ id: "s-0", order: 0, kind: "cook", text: "Kok alt." }],
        confidence: 0.4,
        status: "needs_review",
      }),
    );
    const result = await runEquipStep(candidate(), recipe(), client, stores(saved));

    expect(result.outcome).toBe("halted");
    expect(result.candidate.status).toBe("explained");
    expect(result.data).toBeUndefined();
  });
});

describe("recipeGuidedStepContext – admin-beskjeder (ADR 0160)", () => {
  it("henter beskjedene for kandidaten via porten og formaterer «kontekst: beskjed»", async () => {
    const withInstructions: PipelineStores = {
      ...stores({ candidates: [] }),
      adminInstructions: {
        listFor: (candidateId) =>
          Promise.resolve(
            candidateId === "cand-1"
              ? [
                  {
                    issueId: "issue-1",
                    action: "requeue" as const,
                    instruction: "Del løken i tynnere skiver.",
                    context: "Ubrukt utstyr: «bolle»",
                    recordedAt: TS,
                  },
                ]
              : [],
          ),
      },
    };
    const context = await recipeGuidedStepContext(recipe(), withInstructions, "cand-1");
    expect(context.adminInstructions).toEqual([
      "Ubrukt utstyr: «bolle»: Del løken i tynnere skiver.",
    ]);
    // Uten kandidat-id (eller uten port) utelates feltet helt.
    const withoutId = await recipeGuidedStepContext(recipe(), withInstructions);
    expect(withoutId.adminInstructions).toBeUndefined();
    const withoutPort = await recipeGuidedStepContext(
      recipe(),
      stores({ candidates: [] }),
      "cand-1",
    );
    expect(withoutPort.adminInstructions).toBeUndefined();
  });

  it("gir agenten linjene slik leseren ser dem, uten mengden når den er et beregningsanslag", async () => {
    const [onion, water] = recipe().ingredients;
    const context = await recipeGuidedStepContext(
      {
        ...recipe(),
        ingredients: [
          { ...onion!, form: "tørket", note: undefined },
          { ...water!, note: "anslått mengde (kilden oppgir ingen); rikelig, til koking" },
          {
            ingredientId: "ing-lok",
            unspecifiedQuantity: true,
            optional: true,
            note: "etter smak",
          },
        ],
      },
      stores({ candidates: [] }),
    );
    expect(context.ingredients).toEqual([
      { position: 0, name: "tørket løk", amount: "100 g" },
      { position: 1, name: "rikelig med vann til koking" },
      { position: 2, name: "løk etter smak", optional: true },
    ]);
  });

  it.each([
    ["½ teaspoon baking soda", 2.3, "½ ts"],
    ["3/8 teaspoon baking soda", 1.7, "0.38 ts"],
  ])(
    "gir agenten skjemålet leseren ser, uten å runde bort noe: %s",
    async (sourceLine, grams, amount) => {
      const context = await recipeGuidedStepContext(
        {
          ...recipe(),
          ingredients: [
            {
              ingredientId: "ing-natron",
              displayQuantity: grams,
              displayUnit: "g",
              canonicalQuantity: grams,
              canonicalUnit: "g",
              sourceLines: [sourceLine],
              optional: false,
            },
          ],
        },
        stores({ candidates: [] }),
      );
      expect(context.ingredients[0]?.amount).toBe(amount);
    },
  );

  it("sender med navnet på ingredienser som er tatt ut av oppskriften", async () => {
    const context = await recipeGuidedStepContext(
      { ...recipe(), removedIngredientIds: ["ing-oliven"] },
      stores({ candidates: [] }),
    );
    expect(context.removedIngredients).toEqual(["ing-oliven"]);
    const without = await recipeGuidedStepContext(recipe(), stores({ candidates: [] }));
    expect(without.removedIngredients).toBeUndefined();
  });

  it("svelger lesefeil fra porten (beskjeder er veiledning, aldri blokkerende)", async () => {
    const failing: PipelineStores = {
      ...stores({ candidates: [] }),
      adminInstructions: { listFor: () => Promise.reject(new Error("boom")) },
    };
    const context = await recipeGuidedStepContext(recipe(), failing, "cand-1");
    expect(context.adminInstructions).toBeUndefined();
  });
});

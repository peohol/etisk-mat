import { describe, expect, it } from "vitest";
import type { RecipeStep } from "./recipeStep";
import {
  adminStepId,
  assembleEditedSteps,
  coerceKindForPhase,
  groupStepsByPhase,
  isGatherStep,
  PHASE_DEFAULT_KIND,
  PHASE_TITLES,
  recipeInstructionTexts,
} from "./recipeStepEditing";

/** Et komplett steg med defaults (som etter Zod-parse) for testene. */
function step(
  partial: Partial<RecipeStep> & Pick<RecipeStep, "id" | "order" | "kind">,
): RecipeStep {
  return {
    text: `Tekst for ${partial.id}`,
    ingredientRefs: [],
    equipment: [],
    introducesContainers: [],
    usesContainerIds: [],
    dependsOn: [],
    ...partial,
  };
}

describe("coerceKindForPhase", () => {
  it("beholder typen når den allerede hører til fasen", () => {
    expect(coerceKindForPhase("bake", "Tilbereding", false)).toBe("bake");
    expect(coerceKindForPhase("measure", "Forberedelser", false)).toBe("measure");
  });

  it("bruker fasens standardtype når typen ikke hører til fasen", () => {
    expect(coerceKindForPhase("cook", "Forberedelser", false)).toBe("prep");
    expect(coerceKindForPhase("cook", "Servering", true)).toBe("serve");
  });

  it("lar en forberedelse stå midt i tilberedingen, men ikke som første steg der", () => {
    expect(coerceKindForPhase("prep", "Tilbereding", true)).toBe("prep");
    const moved = coerceKindForPhase("prep", "Tilbereding", false);
    const [preparation, cooking] = groupStepsByPhase([
      step({ id: "s1", order: 0, kind: "prep" }),
      step({ id: "s2", order: 1, kind: moved }),
    ]);
    expect(preparation?.steps.map(({ id }) => id)).toEqual(["s1"]);
    expect(cooking?.steps.map(({ id }) => id)).toEqual(["s2"]);
  });

  it("har en standardtype for hver fase", () => {
    for (const title of PHASE_TITLES) {
      expect(PHASE_DEFAULT_KIND[title]).toBeDefined();
    }
  });
});

describe("assembleEditedSteps", () => {
  it("legger «finn fram»-stegene først og reindekserer order 0..n-1", () => {
    const gather = [step({ id: "g1", order: 0, kind: "gather_ingredients" })];
    const edited = [
      step({ id: "s2", order: 7, kind: "prep" }),
      step({ id: "s3", order: 3, kind: "cook" }),
    ];
    const assembled = assembleEditedSteps(gather, edited);
    expect(assembled.map((s) => s.id)).toEqual(["g1", "s2", "s3"]);
    expect(assembled.map((s) => s.order)).toEqual([0, 1, 2]);
  });

  it("fjerner dependsOn-referanser til slettede steg (og selv-referanser)", () => {
    const edited = [
      step({ id: "s1", order: 0, kind: "prep", dependsOn: ["slettet", "s2", "s1"] }),
      step({ id: "s2", order: 1, kind: "cook" }),
    ];
    const assembled = assembleEditedSteps([], edited);
    expect(assembled[0]?.dependsOn).toEqual(["s2"]);
  });

  it("beholder beholder-referanser kun når beholderen innføres i et TIDLIGERE steg", () => {
    const edited = [
      // Bruker beholderen FØR den innføres → referansen ryddes bort.
      step({ id: "s1", order: 0, kind: "prep", usesContainerIds: ["bolle"] }),
      step({
        id: "s2",
        order: 1,
        kind: "prep",
        introducesContainers: [{ id: "bolle", label: "bollen" }],
      }),
      step({ id: "s3", order: 2, kind: "cook", usesContainerIds: ["bolle", "ukjent"] }),
    ];
    const assembled = assembleEditedSteps([], edited);
    expect(assembled[0]?.usesContainerIds).toEqual([]);
    expect(assembled[2]?.usesContainerIds).toEqual(["bolle"]);
  });
});

describe("groupStepsByPhase", () => {
  it("grupperer i kanonisk faserekkefølge og sorterer på order innen fasen", () => {
    const steps = [
      step({ id: "serve", order: 4, kind: "serve" }),
      step({ id: "cook2", order: 3, kind: "cook" }),
      step({ id: "prep1", order: 1, kind: "prep" }),
      step({ id: "cook1", order: 2, kind: "combine" }),
      step({ id: "gather", order: 0, kind: "gather_equipment" }),
    ];
    const groups = groupStepsByPhase(steps);
    expect(groups.map((group) => group.title)).toEqual([
      "Forberedelser",
      "Tilbereding",
      "Servering",
    ]);
    expect(groups[0]?.steps.map((s) => s.id)).toEqual(["prep1"]);
    expect(groups[1]?.steps.map((s) => s.id)).toEqual(["cook1", "cook2"]);
    expect(groups[2]?.steps.map((s) => s.id)).toEqual(["serve"]);
  });

  it("endrer aldri rekkefølgen: en forberedelse underveis blir stående der den gjøres", () => {
    const groups = groupStepsByPhase([
      step({ id: "kok", order: 0, kind: "cook" }),
      step({ id: "hakk", order: 1, kind: "prep" }),
      step({ id: "server", order: 2, kind: "serve" }),
    ]);
    expect(groups.map((group) => group.steps.map((s) => s.id))).toEqual([
      [],
      ["kok", "hakk"],
      ["server"],
    ]);
  });
});

describe("recipeInstructionTexts", () => {
  const old = { preparationSteps: ["Hakk oliven."], cookingSteps: ["Bland."], steps: ["Alt."] };
  const guided = [
    step({ id: "b", order: 2, kind: "combine", text: "Bland salaten." }),
    step({ id: "a", order: 1, kind: "prep", text: "Hakk persillen." }),
    step({ id: "g", order: 0, kind: "gather_ingredients" }),
  ];

  it("bruker de veiledede stegene i rekkefølge, uten «finn fram»", () => {
    expect(recipeInstructionTexts({ ...old, structuredSteps: guided })).toEqual([
      "Hakk persillen.",
      "Bland salaten.",
    ]);
  });

  it("bruker den eldre teksten når ingen veiledede steg sier hva man gjør", () => {
    expect(recipeInstructionTexts(old)).toEqual(["Hakk oliven.", "Bland."]);
    expect(recipeInstructionTexts({ ...old, structuredSteps: guided.slice(2) })).toEqual([
      "Hakk oliven.",
      "Bland.",
    ]);
    expect(recipeInstructionTexts({ ...old, preparationSteps: [], cookingSteps: [] })).toEqual([
      "Alt.",
    ]);
  });
});

describe("isGatherStep / adminStepId", () => {
  it("gjenkjenner «finn fram»-steg", () => {
    expect(isGatherStep({ kind: "gather_ingredients" })).toBe(true);
    expect(isGatherStep({ kind: "gather_equipment" })).toBe(true);
    expect(isGatherStep({ kind: "prep" })).toBe(false);
  });

  it("bygger lesbare admin-steg-id-er", () => {
    expect(adminStepId("abc123")).toBe("step-admin-abc123");
  });
});

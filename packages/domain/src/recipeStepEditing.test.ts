import { describe, expect, it } from "vitest";
import type { RecipeStep } from "./recipeStep";
import {
  adminStepId,
  alignStepIngredientRefs,
  assembleEditedSteps,
  coerceKindForPhase,
  groupStepsByPhase,
  isGatherStep,
  PHASE_DEFAULT_KIND,
  PHASE_TITLES,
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
    expect(coerceKindForPhase("bake", "Tilbereding")).toBe("bake");
    expect(coerceKindForPhase("measure", "Forberedelser")).toBe("measure");
  });

  it("bruker fasens standardtype når typen ikke hører til fasen", () => {
    expect(coerceKindForPhase("cook", "Forberedelser")).toBe("prep");
    expect(coerceKindForPhase("prep", "Tilbereding")).toBe("cook");
    expect(coerceKindForPhase("cook", "Servering")).toBe("serve");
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

describe("alignStepIngredientRefs", () => {
  const refs = (...positions: number[]) =>
    positions.map((recipeIngredientPosition) => ({ recipeIngredientPosition }));
  const positionsById = (steps: readonly RecipeStep[]) =>
    Object.fromEntries(
      steps.map((s) => [s.id, s.ingredientRefs.map((ref) => ref.recipeIngredientPosition)]),
    );

  it("flytter mengden til steget redaktøren flyttet ingrediensen til (gresk salat)", () => {
    const names = ["Vannmelon", "Feta", "Olivenolje", "Balsamicoeddik", "Havsalt"];
    const steps = [
      step({
        id: "finn",
        order: 0,
        kind: "gather_ingredients",
        ingredientRefs: refs(0, 1, 2, 3, 4),
      }),
      step({
        id: "bland",
        order: 1,
        kind: "combine",
        text: "Ha feta i salatbollen sammen med vannmelonen. Hell over olivenolje og vend forsiktig.",
        ingredientRefs: refs(0, 1),
      }),
      step({
        id: "server",
        order: 2,
        kind: "serve",
        text: "Server med salt og balsamicoeddik.",
        ingredientRefs: refs(2, 3, 4),
      }),
    ];
    const aligned = alignStepIngredientRefs(steps, names);
    // «Salt» er ikke navnet «Havsalt», og ingen andre steg nevner det, så det blir stående.
    expect(positionsById(aligned)).toEqual({
      finn: [0, 1, 2, 3, 4],
      bland: [0, 1, 2],
      server: [3, 4],
    });
    expect(aligned.map((s) => s.text)).toEqual(steps.map((s) => s.text));
    expect(alignStepIngredientRefs(aligned, names)).toEqual(aligned);
  });

  it("tar med mengden og notatet koblingen har, og kobler et nytt steg", () => {
    const oil = {
      recipeIngredientPosition: 0,
      displayQuantity: 2,
      displayUnit: "ss" as const,
      note: "lunken",
    };
    const aligned = alignStepIngredientRefs(
      [
        step({ id: "a", order: 0, kind: "cook", text: "Stek løken i olivenoljen." }),
        step({ id: "b", order: 1, kind: "serve", text: "Server.", ingredientRefs: [oil] }),
      ],
      ["Olivenolje, ekstra virgin", "Løk"],
    );
    expect(aligned[0]!.ingredientRefs).toEqual([oil, { recipeIngredientPosition: 1 }]);
    expect(aligned[1]!.ingredientRefs).toEqual([]);
  });

  it("rører ikke koblinger som stemmer, er delt på flere steg eller er tvetydige", () => {
    const unchanged = (texts: string[], linked: number[][], names: (string | undefined)[]) => {
      const steps = texts.map((text, order) =>
        step({
          id: `s${order}`,
          order,
          kind: "cook",
          text,
          ingredientRefs: refs(...linked[order]!),
        }),
      );
      expect(alignStepIngredientRefs(steps, names)).toEqual(steps);
    };
    // Steget nevner ingrediensen selv.
    unchanged(["Mål opp oljen: olivenolje.", "Tilsett olivenolje."], [[], [0]], ["Olivenolje"]);
    // Delt på to steg.
    unchanged(["Ha i smør.", "Rør.", "Vend."], [[], [0], [0]], ["Smør"]);
    // Passer på to linjer.
    unchanged(["Ha i paprika.", "Rør."], [[], [0, 1]], ["Paprika", "Paprika, rød"]);
    // Ukjent navn, eller ingen steg nevner den.
    unchanged(["Ha i smør.", "Rør."], [[], [0]], [undefined]);
    unchanged(["Ha i melk.", "Rør."], [[], [0]], ["Smør"]);
  });
});

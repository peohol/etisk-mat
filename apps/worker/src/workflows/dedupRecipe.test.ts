import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { dedupRecipe } from "./dedupRecipe";

const TS = "2026-06-12T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  candidateTitle: "Linsegryte med gulrot",
  candidateIngredientNames: ["røde linser", "gulrot", "løk", "buljong"],
  existing: [
    {
      recipeId: "recipe-rod-linsegryte",
      title: "Rød linsegryte",
      ingredientNames: ["røde linser", "gulrot", "løk", "grønnsaksbuljong"],
    },
  ],
};

describe("dedupRecipe (frakoblet)", () => {
  it("duplicate mot kjent oppskrift → succeeded med beslutning", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        decision: "duplicate",
        duplicateOfRecipeId: "recipe-rod-linsegryte",
        reasoning: "Samme hovedingredienser og format; navnet er synonymt.",
        confidence: 0.9,
      }),
    );
    const result = await dedupRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("recipe_import");
    expect(result.run.promptVersion?.promptKey).toBe("recipe-dedup");
    expect(result.run.status).toBe("succeeded");
    expect(result.data?.decision).toBe("duplicate");
    expect(result.data?.duplicateOfRecipeId).toBe("recipe-rod-linsegryte");
  });

  it("modellen finner på en ukjent id → needs_review (referanse-lås)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        decision: "duplicate",
        duplicateOfRecipeId: "recipe-finnes-ikke",
        reasoning: "Ligner.",
        confidence: 0.8,
      }),
    );
    const result = await dedupRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.join(" ")).toContain("duplicateOfRecipeId");
    expect(result.data).toBeUndefined();
  });

  it("unique → succeeded uten duplikat-referanse", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        decision: "unique",
        reasoning: "Ulik hovedingrediens og annet format.",
        confidence: 0.85,
      }),
    );
    const result = await dedupRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("succeeded");
    expect(result.data?.decision).toBe("unique");
    expect(result.data?.duplicateOfRecipeId).toBeUndefined();
  });
});

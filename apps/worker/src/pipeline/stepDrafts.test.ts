import { rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFilePipelineStores } from "./fileStores";
import { createFrikadellerPipeline, FRIKADELLER } from "./frikadellerFixture";
import { listStepDraftIds, readStepDraft, stepDraftPath } from "./stepDrafts";

const PIPELINE_DIR = fileURLToPath(new URL("../../../../data/pipeline", import.meta.url));

describe("utkastene i data/pipeline/step-drafts", async () => {
  const stores = createFilePipelineStores(PIPELINE_DIR);
  const ids = await listStepDraftIds(PIPELINE_DIR);

  it("kan brukes av neste kjøring slik de er", async () => {
    const wrong = [];
    for (const id of ids) {
      const read = await readStepDraft(PIPELINE_DIR, id, stores);
      if ("problems" in read) wrong.push(...read.problems.map((problem) => `${id}: ${problem}`));
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});

/** Kjører mot faste testdata, med utkast i en egen mappe. */
describe("readStepDraft", () => {
  const { recipeId } = FRIKADELLER;
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await createFrikadellerPipeline();
  });
  afterEach(() => rm(baseDir, { recursive: true, force: true }));

  const read = async (draft: object) => {
    await writeFile(
      stepDraftPath(baseDir, recipeId),
      JSON.stringify({ recipeId, steps: ["Stek kakene i smør til de er gjennomstekt."], ...draft }),
    );
    return readStepDraft(baseDir, recipeId, createFilePipelineStores(baseDir));
  };

  // Referansen i bestillingen (#959): valgfri hvitløk tilbake på listen uten at skårene flytter seg.
  it("setter inn valgfri hvitløk uten å endre skårene", async () => {
    const result = await read({
      restore: [{ ingredientId: "ing-mvt-hvitlok", sourceLine: "Minced garlic (optional)" }],
    });
    expect(result).toMatchObject({ recipe: { steps: [expect.any(String)], cookingSteps: [] } });
    if (!("recipe" in result)) return;
    expect(result.recipe.ingredients.at(-1)).toMatchObject({
      ingredientId: "ing-mvt-hvitlok",
      optional: true,
      unspecifiedQuantity: true,
    });
    expect(result.recipe.removedIngredientIds).toBeUndefined();
  });

  it("avviser et felt formatet ikke har, og en mengde", async () => {
    expect(
      await read({ lines: [{ ingredientId: "ing-kalvekjott", displayQuantity: 300 }] }),
    ).toMatchObject({ problems: [expect.stringContaining("displayQuantity")] });
  });
});

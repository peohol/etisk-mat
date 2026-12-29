import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFilePipelineStores } from "./fileStores";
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

/** Kjører mot de ekte oppskriftene, men med utkast i en egen mappe. */
describe("readStepDraft", () => {
  const recipeId = "recipe-frikadeller-av-kalv-og-svin";
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await mkdtemp(path.join(tmpdir(), "stegutkast-"));
    await mkdir(path.join(baseDir, "step-drafts"));
    for (const dir of ["recipes", "work", "ingredients", "evidence"]) {
      await symlink(path.join(PIPELINE_DIR, dir), path.join(baseDir, dir));
    }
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

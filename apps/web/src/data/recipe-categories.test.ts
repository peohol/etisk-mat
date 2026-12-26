import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasServingRole, Recipe } from "@etisk-mat/domain";
import { findPipelineDir } from "./pipeline-admin";
import { loadPipelineReference, withRecipeCategories } from "./pipeline-reference";

/* Kategoriene i de ekte oppskriftsfilene (#825): oppskriften, arbeidskopien og referansedataen må si det samme.
   Ellers går en kategori tapt ved neste kjøring, eller nettstedet viser en gammel. */

const pipelineDir = findPipelineDir()!;
const recipesDir = path.join(pipelineDir, "recipes");
const readRecipe = (file: string, pick: (raw: Record<string, unknown>) => unknown) =>
  Recipe.parse(pick(JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>));

const files = readdirSync(recipesDir)
  .filter((name) => name.endsWith(".json"))
  .map((name) => {
    const file = path.join(recipesDir, name);
    const { candidateId } = JSON.parse(readFileSync(file, "utf8")) as { candidateId: string };
    return {
      recipe: readRecipe(file, (raw) => raw.recipe),
      workFile: path.join(pipelineDir, "work", candidateId, "recipe.json"),
    };
  });

describe("kategoriene i oppskriftsfilene", () => {
  it("har minst én serveringsrolle på alt som er publisert", () => {
    const missing = files.filter(
      ({ recipe }) => recipe.status === "published" && !hasServingRole(recipe),
    );
    expect(missing.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("er de samme i arbeidskopien (rett med «pnpm pipeline set-categories»)", () => {
    const different = files
      .filter(({ workFile }) => existsSync(workFile))
      .filter(({ recipe, workFile }) => {
        const work = readRecipe(workFile, (raw) => raw);
        return JSON.stringify(work.categories) !== JSON.stringify(recipe.categories);
      });
    expect(different.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("er de samme i referansedataen nettstedet bruker (rett med «pnpm sync:reference»)", () => {
    const inFiles = files.flatMap(({ recipe }) =>
      recipe.categories ? [[recipe.id, recipe.categories] as const] : [],
    );
    expect(Object.fromEntries(loadPipelineReference().recipeCategories)).toEqual(
      Object.fromEntries(inFiles),
    );
  });

  it("legges på oppskrifter fra databasen, som ikke har dem, og andre felt står urørt", () => {
    const stored = files.map(({ recipe: { categories: _categories, ...recipe } }) => recipe);
    expect(withRecipeCategories(stored).map(({ categories }) => categories)).toEqual(
      files.map(({ recipe }) => recipe.categories),
    );
    const unknown = { ...stored[0]!, id: "recipe-finnes-ikke" };
    expect(withRecipeCategories([unknown])).toEqual([unknown]);
  });
});

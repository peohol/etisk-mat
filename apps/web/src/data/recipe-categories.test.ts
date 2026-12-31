import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasServingRole, Recipe } from "@etisk-mat/domain";
import { findPipelineDir } from "./pipeline-admin";
import { loadPipelineReference, withRecipeFileData } from "./pipeline-reference";

/* Kategoriene (#825) og porsjonene (ADR 20270101-h4x4) i de ekte oppskriftsfilene: oppskriften, arbeidskopien og
   referansedataen må si det samme. Ellers går de tapt ved neste kjøring, eller nettstedet viser gamle. */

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

describe("kategoriene og porsjonene i oppskriftsfilene", () => {
  it("har minst én serveringsrolle på alt som er publisert", () => {
    const missing = files.filter(
      ({ recipe }) => recipe.status === "published" && !hasServingRole(recipe),
    );
    expect(missing.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("er de samme i arbeidskopien (rett med «pnpm pipeline set-categories» eller «set-portions»)", () => {
    const different = files
      .filter(({ workFile }) => existsSync(workFile))
      .filter(({ recipe, workFile }) => {
        const work = readRecipe(workFile, (raw) => raw);
        const own = ({ categories, portions }: Recipe) => JSON.stringify([categories, portions]);
        return own(work) !== own(recipe);
      });
    expect(different.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("er de samme i referansedataen nettstedet bruker (rett med «pnpm sync:reference»)", () => {
    const inFiles = (key: "categories" | "portions") =>
      Object.fromEntries(
        files.flatMap(({ recipe }) => (recipe[key] ? [[recipe.id, recipe[key]] as const] : [])),
      );
    const { recipeCategories, recipePortions } = loadPipelineReference();
    expect(Object.fromEntries(recipeCategories)).toEqual(inFiles("categories"));
    expect(Object.fromEntries(recipePortions)).toEqual(inFiles("portions"));
  });

  it("legges på oppskrifter fra databasen, som ikke har dem, og andre felt står urørt", () => {
    const stored = files.map(
      ({ recipe: { categories: _categories, portions: _portions, ...recipe } }) => recipe,
    );
    expect(withRecipeFileData(stored)).toEqual(files.map(({ recipe }) => recipe));
    const unknown = { ...stored[0]!, id: "recipe-finnes-ikke" };
    expect(withRecipeFileData([unknown])).toEqual([unknown]);
  });
});

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  flowSheetOf,
  hasServingRole,
  hasStepFlow,
  Recipe,
  stepFlowProblems,
} from "@etisk-mat/domain";
import { findPipelineDir } from "./pipeline-admin";
import {
  loadPipelineReference,
  replacedRecipeSlugs,
  withRecipeAdaptation,
  withRecipeFileData,
  withStepFlow,
} from "./pipeline-reference";

/* Kategoriene (#825), porsjonene (ADR 20270101-h4x4) og rekkefølgen i stegene (ADR 20270101-6wx4) i de ekte oppskriftsfilene: oppskriften, arbeidskopien og
   referansedataen må si det samme. Ellers går de tapt ved neste kjøring, eller nettstedet viser gamle. */

const pipelineDir = findPipelineDir()!;
const recipesDir = path.join(pipelineDir, "recipes");
const readRecipe = (file: string, pick: (raw: Record<string, unknown>) => unknown) =>
  Recipe.parse(pick(JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>));

const files = readdirSync(recipesDir)
  .filter((name) => name.endsWith(".json"))
  .flatMap((name) => {
    const file = path.join(recipesDir, name);
    const { candidateId, recipe } = JSON.parse(readFileSync(file, "utf8")) as {
      candidateId: string;
      recipe: { id: string };
    };
    // Det som er tatt ut av bruk, legges ikke på noen oppskrift.
    if (loadPipelineReference().withdrawnRecipes.has(recipe.id)) return [];
    return {
      recipe: readRecipe(file, (raw) => raw.recipe),
      workFile: path.join(pipelineDir, "work", candidateId, "recipe.json"),
    };
  });

/** Slik oppskriften ligger i databasen når rekkefølgen ble vurdert etterpå. */
const withoutStepFlow = (recipe: Recipe): Recipe =>
  hasStepFlow(recipe.structuredSteps ?? [])
    ? {
        ...recipe,
        structuredSteps: recipe.structuredSteps!.map(({ flow: _flow, ...step }) => ({
          ...step,
          dependsOn: [],
        })),
      }
    : recipe;

describe("kategoriene og porsjonene i oppskriftsfilene", () => {
  it("har minst én serveringsrolle på alt som er publisert", () => {
    const missing = files.filter(
      ({ recipe }) => recipe.status === "published" && !hasServingRole(recipe),
    );
    expect(missing.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("er de samme i arbeidskopien (rett med «pnpm pipeline set-categories», «set-portions» eller «set-step-flow»)", () => {
    const different = files
      .filter(({ workFile }) => existsSync(workFile))
      .filter(({ recipe, workFile }) => {
        const work = readRecipe(workFile, (raw) => raw);
        const own = ({ categories, portions, structuredSteps = [] }: Recipe) =>
          JSON.stringify([categories, portions, flowSheetOf(structuredSteps)]);
        return own(work) !== own(recipe);
      });
    expect(different.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("er de samme i referansedataen nettstedet bruker (rett med «pnpm sync:reference»)", () => {
    const inFiles = (key: "categories" | "portions") =>
      Object.fromEntries(
        files.flatMap(({ recipe }) => (recipe[key] ? [[recipe.id, recipe[key]] as const] : [])),
      );
    const { recipeCategories, recipePortions, recipeStepFlows } = loadPipelineReference();
    expect(Object.fromEntries(recipeCategories)).toEqual(inFiles("categories"));
    expect(Object.fromEntries(recipePortions)).toEqual(inFiles("portions"));
    expect(Object.fromEntries(recipeStepFlows)).toEqual(
      Object.fromEntries(
        files.flatMap(({ recipe: { id, structuredSteps = [] } }) => {
          const sheet = flowSheetOf(structuredSteps);
          return sheet ? [[id, sheet] as const] : [];
        }),
      ),
    );
  });

  it("har de samme tilpasningene i referansedataen", () => {
    expect(Object.fromEntries(loadPipelineReference().recipeAdaptations)).toEqual(
      Object.fromEntries(
        files.flatMap(({ recipe: { id, adaptation } }) => (adaptation ? [[id, adaptation]] : [])),
      ),
    );
  });

  it("har en rekkefølge som henger sammen i alle oppskriftene der den er vurdert", () => {
    const broken = files.flatMap(({ recipe: { id, structuredSteps = [] } }) =>
      hasStepFlow(structuredSteps)
        ? stepFlowProblems(structuredSteps).map((problem) => `${id}: ${problem}`)
        : [],
    );
    expect(broken).toEqual([]);
  });

  it("legges på oppskrifter fra databasen, som ikke har dem, og andre felt står urørt", () => {
    const stored = files.map(
      ({ recipe: { categories: _categories, portions: _portions, ...recipe } }) =>
        withoutStepFlow(recipe),
    );
    expect(withRecipeFileData(stored)).toEqual(files.map(({ recipe }) => recipe));
    const unknown = { ...stored[0]!, id: "recipe-finnes-ikke" };
    expect(withRecipeFileData([unknown])).toEqual([unknown]);
  });

  it("sier bare at oppskriften er tilpasset når det er den tilpassede versjonen som vises", () => {
    const { recipe } = files[0]!;
    const change = {
      sourceLines: ["2 slices American cheese"],
      ownLines: [],
      lines: [{ ingredientId: "ing-ost", name: "ost", quantity: 40, unit: "g" as const }],
      reason: "Amerikansk smelteost er lite vanlig i Norge.",
    };
    const adaptation = { sourceTitle: "Omelet", changes: [change] };
    const showing = (line: string): Recipe => ({
      ...recipe,
      ingredients: [{ ...recipe.ingredients[0]!, sourceLines: [line] }],
    });
    const shown = (line: string) => withRecipeAdaptation(showing(line), adaptation).adaptation;
    expect(shown("40 g ost")).toEqual(adaptation);
    expect(shown("2 slices American cheese")).toBeUndefined();
  });

  it("skjuler en erstattet oppskrift først når den nye er synlig", () => {
    const reference = { replacedRecipes: new Map([["recipe-ny", "gammel"]]) };
    const shown = (...recipes: { id: string; externalId?: string }[]) =>
      replacedRecipeSlugs(recipes, reference);
    expect(shown({ id: "recipe-gammel" })).toEqual([]);
    // Databasen har sin egen id, og oppskriftens id i externalId.
    expect(shown({ id: "uuid", externalId: "recipe-ny" }, { id: "recipe-gammel" })).toEqual([
      "gammel",
    ]);
  });

  it("legger rekkefølgen bare på den fremgangsmåten den er vurdert for", () => {
    const { recipe } = files.find(({ recipe: { id } }) => id === "recipe-bananbrod")!;
    const texts = recipe.structuredSteps!.filter(({ kind }) => !kind.startsWith("gather_"));
    const sheet = texts.map(({ text }, index) => ({
      text,
      after: index === 0 ? [] : [index],
      activeMinutes: { low: 1, high: 5 },
      unattended: false,
      flexible: false,
    }));
    const stored = withoutStepFlow(recipe);
    expect(flowSheetOf(withStepFlow(stored, sheet).structuredSteps!)).toEqual(sheet);
    const edited = {
      ...stored,
      structuredSteps: stored.structuredSteps!.map((step) =>
        step.text === sheet[1]!.text ? { ...step, text: "Redaktørens egen tekst." } : step,
      ),
    };
    expect(withStepFlow(edited, sheet)).toEqual(edited);
  });
});

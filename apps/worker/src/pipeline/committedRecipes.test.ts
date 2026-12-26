import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ExtractedRecipe, Recipe, withoutEstimatedPieceMass } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { resolveIngredientMassGrams } from "@etisk-mat/scoring";
import { describe, expect, it } from "vitest";

/*
 * Oppskriftene i køen følger samme regler som nye (#674): et antall porsjoner kilden ikke oppgir er
 * merket som anslag, og ingen vekt per stykk er anslått av modellen.
 */
const PIPELINE_DIR = fileURLToPath(new URL("../../../../data/pipeline", import.meta.url));

/**
 * Oppskriftene som alt lå på nettstedet da regelen kom. Merkes de, forsvinner de fra katalogen, så de
 * venter på avgjørelsen om hvordan et anslag skal vises. Nye oppskrifter skal ikke inn her.
 */
const LIVE_BEFORE_RULE = new Set(["recipe-gresk-salat", "recipe-speilegg", "recipe-tzatziki"]);

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

const committed = readdirSync(path.join(PIPELINE_DIR, "recipes"))
  .filter((file) => file.endsWith(".json"))
  .map((file) => {
    const entry = readJson(path.join(PIPELINE_DIR, "recipes", file)) as {
      recipe: unknown;
      candidateId: string;
    };
    const extractPath = path.join(PIPELINE_DIR, "work", entry.candidateId, "extract.json");
    return {
      recipe: Recipe.parse(entry.recipe),
      extract: existsSync(extractPath) ? ExtractedRecipe.parse(readJson(extractPath)) : undefined,
    };
  })
  .filter(({ recipe }) => !LIVE_BEFORE_RULE.has(recipe.id));

describe("oppskriftene i køen (#674)", () => {
  it("er merket når kilden ikke oppgir antall porsjoner, og bare da", () => {
    const wrong = committed.filter(
      ({ recipe, extract }) =>
        extract !== undefined &&
        (extract.servings === undefined) !== (recipe.servingsNotInSource === true),
    );
    expect(wrong.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("har ingen vekt per stykk som modellen har anslått", () => {
    const estimated = committed.flatMap(({ recipe }) =>
      recipe.ingredients
        .filter((line) => withoutEstimatedPieceMass(line) !== line)
        .map((line) => `${recipe.id}: ${line.ingredientId}`),
    );
    expect(estimated).toEqual([]);
  });

  // Fasit fra Matvaretabellens porsjoner: én skive loff veier 40 g, ett fedd hvitløk 3 g.
  it.each([
    ["recipe-arme-riddere", "ing-mvt-loff", 120],
    ["recipe-pasta-med-spinat-og-pekannotter", "ing-mvt-hvitlok", 6],
  ])("%s: %s veier %i g ut fra kildebelagt delvekt", (recipeId, ingredientId, grams) => {
    const line = committed
      .find(({ recipe }) => recipe.id === recipeId)
      ?.recipe.ingredients.find((item) => item.ingredientId === ingredientId);
    const ingredient = matvaretabellenImport.ingredients.find((item) => item.id === ingredientId);
    expect(resolveIngredientMassGrams(line!, ingredient!)).toMatchObject({ ok: true, grams });
  });
});

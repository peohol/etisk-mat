import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createStubModelClient } from "@etisk-mat/agents";
import { ExtractedRecipe, Recipe, RecipeCandidate } from "@etisk-mat/domain";
import { describe, expect, it } from "vitest";
import { createFilePipelineStores } from "./fileStores";
import { recipeCanonicalizationReferences, runCanonicalizeStep } from "./steps";

const TS = "2026-12-28T06:00:00.000Z";
const URL = "https://www.example.com/oppskrift/pasta/";
const LINES = ["1 tsp dried basil", "10 g fresh basil", "a few leaves of basil"];

describe("runCanonicalizeStep", () => {
  it("gir hver linje tørket eller fersk urt etter linjens tilstand, også når id-en er felles (#887)", async () => {
    const stores = createFilePipelineStores(await mkdtemp(path.join(tmpdir(), "canonicalize-")), {
      canonicalIngredients: [
        { id: "ing-mvt-basilikum", canonicalName: "Basilikum" },
        { id: "ing-mvt-torket-basilikum", canonicalName: "Tørket basilikum" },
      ],
    });
    const line = (condition?: string) => ({
      ingredientId: "ing-basilikum",
      displayQuantity: 10,
      displayUnit: "g",
      canonicalQuantity: 10,
      canonicalUnit: "g",
      ...(condition ? { condition } : {}),
    });
    const recipe = Recipe.parse({
      id: "recipe-pasta",
      title: "Pasta",
      slug: "pasta",
      servings: 2,
      ingredients: [line("tørket"), line("fersk"), line()],
      steps: ["Bland alt."],
      source: {
        id: "src-1",
        sourceType: "manual_entry",
        title: "Kilde",
        url: URL,
        retrievedAt: TS,
      },
      createdAt: TS,
      updatedAt: TS,
    });
    const extract = ExtractedRecipe.parse({
      title: "Pasta",
      language: "en",
      ingredientLines: LINES,
      steps: ["Mix."],
      servings: 2,
      sourceUrl: URL,
    });
    const candidate = RecipeCandidate.parse({
      id: "cand-1",
      status: "deduped",
      sourceRecordId: "src-1",
      sourceUrl: URL,
      fingerprint: "url:example.com/pasta",
      discoveredAt: TS,
      statusChangedAt: TS,
    });
    const client = createStubModelClient(() =>
      JSON.stringify({
        decisions: [
          {
            recipeIngredientId: "ing-basilikum",
            decision: "match_existing",
            canonicalIngredientId: "ing-mvt-basilikum",
            mergeConfidence: 0.95,
            mergeReason: "Samme urt.",
          },
        ],
      }),
    );

    const { outcome, data } = await runCanonicalizeStep(
      candidate,
      { extract, recipe },
      client,
      stores,
    );

    const expected = ["ing-mvt-torket-basilikum", "ing-mvt-basilikum", "ing-mvt-basilikum"];
    expect(outcome).toBe("advanced");
    expect(data?.recipe.ingredients.map(({ ingredientId }) => ingredientId)).toEqual(expected);
    expect(data?.lineMatches.map(({ ingredientId }) => ingredientId)).toEqual(expected);
  });
});

describe("recipeCanonicalizationReferences", () => {
  const ingredientLines = ["250 g beans", "enough water to cover all ingredients", "1 cup rice"];
  const references = (ingredients: { ingredientId: string; sourceLines?: string[] }[]) =>
    recipeCanonicalizationReferences(
      { ingredients: ingredients as unknown as Recipe["ingredients"] },
      { ingredientLines },
    );

  // Bønnegryten hadde risen før vannet, og risen fikk kildelinjen til vannet (#1112).
  it("bruker linjens egne kildelinjer, uansett rekkefølge", () => {
    expect(
      references([
        { ingredientId: "ing-bonner", sourceLines: ["250 g beans"] },
        { ingredientId: "ing-ris", sourceLines: ["1 cup rice"] },
        { ingredientId: "ing-vann", sourceLines: ["enough water to cover all ingredients"] },
      ]),
    ).toEqual([
      { recipeIngredientId: "ing-bonner", sourceLines: ["250 g beans"] },
      { recipeIngredientId: "ing-ris", sourceLines: ["1 cup rice"] },
      { recipeIngredientId: "ing-vann", sourceLines: ["enough water to cover all ingredients"] },
    ]);
  });

  it("gjetter ikke på plassen når bare noen av linjene har kildelinjer", () => {
    expect(
      references([
        { ingredientId: "ing-ris", sourceLines: ["1 cup rice"] },
        { ingredientId: "ing-vann" },
        { ingredientId: "ing-bonner" },
      ]).map(({ sourceLines }) => sourceLines),
    ).toEqual([["1 cup rice"], [], []]);
  });

  it("kobler eldre oppskrifter uten kildelinjer på plassen", () => {
    expect(
      references([
        { ingredientId: "ing-bonner" },
        { ingredientId: "ing-vann" },
        { ingredientId: "ing-ris" },
      ]).map(({ sourceLines }) => sourceLines),
    ).toEqual(ingredientLines.map((line) => [line]));
  });
});

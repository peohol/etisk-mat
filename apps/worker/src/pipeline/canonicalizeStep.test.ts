import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createStubModelClient } from "@etisk-mat/agents";
import { ExtractedRecipe, Recipe, RecipeCandidate } from "@etisk-mat/domain";
import { describe, expect, it } from "vitest";
import { createFilePipelineStores } from "./fileStores";
import { runCanonicalizeStep } from "./steps";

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

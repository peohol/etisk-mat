import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import { handleSetPortions } from "./setPortionsCli";

const TS = "2026-06-01T00:00:00.000Z";
const recipe = {
  id: "gryte",
  title: "Gryte",
  slug: "gryte",
  servings: 2,
  ingredients: [
    {
      ingredientId: "ing-linser",
      displayQuantity: 200,
      displayUnit: "g",
      canonicalQuantity: 200,
      canonicalUnit: "g",
    },
    {
      ingredientId: "ing-ris",
      displayQuantity: 110,
      displayUnit: "g",
      canonicalQuantity: 110,
      canonicalUnit: "g",
      gramPerServing: 55,
    },
  ],
  steps: ["Kok alt."],
  source: { id: "srcmeta-gryte", sourceType: "manual_entry", title: "Gryte", retrievedAt: TS },
  tags: [],
  status: "published",
  createdAt: TS,
  updatedAt: TS,
};
const portions = {
  source: { text: "Serves 2", servings: 2 },
  review: {
    servings: 4,
    reason: "To porsjoner er dobbelt så mye som vanlig.",
    certainty: "høy",
    reference: "portion-reference@1.0.0",
  },
  completeFor: ["middag"],
};

let baseDir: string;
const read = async (rel: string) => JSON.parse(await readFile(path.join(baseDir, rel), "utf8"));

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "set-portions-"));
  const write = async (rel: string, value: unknown) => {
    await mkdir(path.dirname(path.join(baseDir, rel)), { recursive: true });
    await writeFile(path.join(baseDir, rel), JSON.stringify(value));
  };
  await write("recipes/gryte.json", {
    recipe,
    sourceIngredientLines: ["linser"],
    candidateId: "c",
  });
  await write("work/c/recipe.json", recipe);
});
afterEach(() => rm(baseDir, { recursive: true, force: true }));

describe("handleSetPortions", () => {
  it("setter antallet begge steder, og regner bare om det som er oppgitt per person", async () => {
    const result = await handleSetPortions(baseDir, { gryte: portions });
    expect(result.message).toContain("Gryte: 2 → 4 porsjoner");
    const { recipe: saved } = await read("recipes/gryte.json");
    for (const next of [saved, await read("work/c/recipe.json")]) {
      expect(next).toMatchObject({ servings: 4, portions });
      expect(next.ingredients.map((l: { displayQuantity: number }) => l.displayQuantity)).toEqual([
        200, 220,
      ]);
      // Ellers finner ikke admin den nye versjonen.
      expect(Date.parse(next.updatedAt)).toBeGreaterThan(Date.parse(TS));
    }
  });

  it("godtar et antall utenfor kildens intervall, og beholder intervallet som kildens", async () => {
    const source = { text: "Serves 1–2", range: { min: 1, max: 2 } };
    await handleSetPortions(baseDir, {
      gryte: { ...portions, source, review: { ...portions.review, servings: 2 } },
    });
    expect((await read("recipes/gryte.json")).recipe.servingsRange).toEqual(source.range);
    const result = await handleSetPortions(baseDir, { gryte: { ...portions, source } });
    expect(result.ok).toBe(true);
    const { recipe: saved } = await read("recipes/gryte.json");
    expect(Recipe.parse(saved)).toMatchObject({ servings: 4, portions: { source } });
    expect(saved.servingsRange).toBeUndefined();
  });

  it("skriver ingenting når vurderingen mangler begrunnelse", async () => {
    const { reason: _reason, ...review } = portions.review;
    const result = await handleSetPortions(baseDir, { gryte: { ...portions, review } });
    expect(result.ok).toBe(false);
    expect((await read("recipes/gryte.json")).recipe).toEqual(recipe);
  });
});

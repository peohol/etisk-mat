import { mkdtemp, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Recipe } from "@etisk-mat/domain";
import { saveImportedRecipe, updateImportedRecipe } from "./fileStores";

// Sikkerhet: `recipe.id` kan i prinsippet komme fra modell-/agent-output (Id-skjemaet er kun
// string.min(1)). En prompt-injeksjon kunne be modellen emittere en sti-traverserende id
// («../../..»). Skrive-sinkene skal da KASTE (fail-closed), ikke skrive filen utenfor `recipes/`.

let baseDir: string;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "path-traversal-"));
});

function recipeWithId(id: string): Recipe {
  return {
    id,
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings: 2,
    ingredients: [
      {
        ingredientId: "ing-1",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      },
    ],
    steps: ["Bland alt sammen."],
    source: {
      id: "src-1",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: "2026-06-01T00:00:00.000Z",
    },
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
  } as Recipe;
}

const TRAVERSAL_IDS = ["../evil", "../../etc/evil", "a/b", "foo\\bar", "with\0null"];

describe("saveImportedRecipe – sti-traversering", () => {
  it("skriver normalt for en trygg id", async () => {
    await saveImportedRecipe(baseDir, {
      recipe: recipeWithId("recipe-havregrot"),
      sourceIngredientLines: [],
      candidateId: "cand-1",
    });
    expect(existsSync(path.join(baseDir, "recipes", "recipe-havregrot.json"))).toBe(true);
  });

  it("kaster på en sti-traverserende recipe.id og skriver INGEN fil", async () => {
    for (const id of TRAVERSAL_IDS) {
      await expect(
        saveImportedRecipe(baseDir, {
          recipe: recipeWithId(id),
          sourceIngredientLines: [],
          candidateId: "cand-1",
        }),
      ).rejects.toThrow(/traversering|Utrygt/i);
    }
    // Ingenting skal ha havnet i recipes/ (og garantert ingenting utenfor baseDir).
    const recipesDir = path.join(baseDir, "recipes");
    const written = existsSync(recipesDir) ? await readdir(recipesDir) : [];
    expect(written).toEqual([]);
  });
});

describe("updateImportedRecipe – sti-traversering", () => {
  it("kaster på en sti-traverserende recipe.id", async () => {
    await expect(updateImportedRecipe(baseDir, recipeWithId("../../evil"))).rejects.toThrow(
      /traversering|Utrygt/i,
    );
  });
});

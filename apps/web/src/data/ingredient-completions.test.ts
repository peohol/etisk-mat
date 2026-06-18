import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadCompletionReview,
  loadIncompleteIngredients,
  parseTemplateFile,
} from "./ingredient-completions";

function seed(): string {
  const baseDir = mkdtempSync(path.join(tmpdir(), "web-compl-"));
  mkdirSync(path.join(baseDir, "ingredients"), { recursive: true });
  mkdirSync(path.join(baseDir, "ingredient-completions"), { recursive: true });
  writeFileSync(
    path.join(baseDir, "ingredients", "ing-limesaft.json"),
    JSON.stringify({
      id: "ing-limesaft",
      canonicalName: "Limesaft",
      slug: "limesaft",
      category: "frukt",
      evidenceIds: [],
      status: "draft",
      isExampleData: false,
      createdAt: "2026-06-18T00:00:00.000Z",
      updatedAt: "2026-06-18T00:00:00.000Z",
    }),
  );
  writeFileSync(
    path.join(baseDir, "ingredient-completions", "ing-limesaft.json"),
    JSON.stringify({
      ingredientId: "ing-limesaft",
      name: "Limesaft",
      task: {
        ingredientId: "ing-limesaft",
        name: "Limesaft",
        fields: [{ key: "kcal", dimension: "ernæring", label: "Energi (kcal)", status: "mangler" }],
        candidates: [{ foodId: "06.999", foodName: "Lime, rå", score: 80 }],
        unknownUnits: [],
        blockedRecipeIds: ["recipe-guacamole"],
      },
      nutritionChoiceFoodId: null,
      nutritionChoiceRationale: null,
      fieldEntries: [
        { key: "kcal", dimension: "ernæring", label: "Energi (kcal)", status: "mangler", decision: null, freeText: null, rationale: null },
      ],
      unitEntries: [],
    }),
  );
  return baseDir;
}

describe("loadIncompleteIngredients (ADR 0099 §8)", () => {
  it("lister tomme utkast med mal-status", () => {
    const { available, items } = loadIncompleteIngredients(seed());
    expect(available).toBe(true);
    expect(items).toHaveLength(1);
    expect(items[0]?.ingredientId).toBe("ing-limesaft");
    expect(items[0]?.status).toBe("til_vurdering");
    expect(items[0]?.missingFieldCount).toBe(1);
  });

  it("er robust mot manglende katalog", () => {
    const result = loadIncompleteIngredients(path.join(tmpdir(), "finnes-ikke-xyz"));
    expect(result.available).toBe(false);
    expect(result.items).toEqual([]);
  });
});

describe("loadCompletionReview", () => {
  it("leser mala med utledet task + kandidater", () => {
    const template = loadCompletionReview("ing-limesaft", seed());
    expect(template?.task.candidates[0]?.foodId).toBe("06.999");
    expect(template?.task.blockedRecipeIds).toEqual(["recipe-guacamole"]);
    expect(template?.fieldEntries[0]?.key).toBe("kcal");
  });
});

describe("parseTemplateFile", () => {
  it("avviser en fil uten gyldig task", () => {
    expect(parseTemplateFile({ ingredientId: "x", name: "X", task: { bogus: true } })).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { RecipeEvidenceGatheringResult } from "./recipeEvidenceGathering";

const covered = {
  ingredientId: "ing-mvt-gulrot",
  ingredientName: "Gulrot",
  dimension: "health" as const,
  covered: true,
  evidenceIds: ["ev-mvt-06-036-kcal"],
  sourceRecordId: "src-matvaretabellen",
};
const gap = {
  ingredientId: "ing-lok",
  ingredientName: "Løk",
  dimension: "health" as const,
  covered: false,
  evidenceIds: [],
  note: "Ingen godkjent ernæringskilde dekker ingrediensen ennå.",
};

describe("RecipeEvidenceGatheringResult", () => {
  it("validerer en dekningsrapport med både dekning og hull", () => {
    const parsed = RecipeEvidenceGatheringResult.parse({
      recipeId: "recipe-lasagne-etisk-mat",
      dimension: "health",
      coverage: [covered, gap],
      coveredCount: 1,
      gapCount: 1,
    });
    expect(parsed.coverage).toHaveLength(2);
  });

  it("avviser feil tellere", () => {
    const result = RecipeEvidenceGatheringResult.safeParse({
      recipeId: "recipe-lasagne-etisk-mat",
      dimension: "health",
      coverage: [covered, gap],
      coveredCount: 2,
      gapCount: 0,
    });
    expect(result.success).toBe(false);
  });

  it("avviser covered=true uten evidenceIds", () => {
    const result = RecipeEvidenceGatheringResult.safeParse({
      recipeId: "r",
      dimension: "health",
      coverage: [{ ...covered, evidenceIds: [] }],
      coveredCount: 1,
      gapCount: 0,
    });
    expect(result.success).toBe(false);
  });

  it("avviser duplikate ingrediensrader", () => {
    const result = RecipeEvidenceGatheringResult.safeParse({
      recipeId: "r",
      dimension: "health",
      coverage: [covered, { ...covered }],
      coveredCount: 2,
      gapCount: 0,
    });
    expect(result.success).toBe(false);
  });

  it("avviser rader med feil dimensjon", () => {
    const result = RecipeEvidenceGatheringResult.safeParse({
      recipeId: "r",
      dimension: "health",
      coverage: [{ ...gap, dimension: "environment" }],
      coveredCount: 0,
      gapCount: 1,
    });
    expect(result.success).toBe(false);
  });
});

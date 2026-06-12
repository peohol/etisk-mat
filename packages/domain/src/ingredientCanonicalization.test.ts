import { describe, expect, it } from "vitest";
import {
  IngredientCanonicalization,
  RecipeCanonicalizationResult,
  ingredientCanonicalizationSchema,
  recipeCanonicalizationResultSchema,
  MIN_MERGE_CONFIDENCE,
} from "./ingredientCanonicalization";

const base = {
  mergeConfidence: 0.9,
  mergeReason: "Eksakt match på normalisert kanonisk navn.",
};

describe("IngredientCanonicalization", () => {
  it("godtar match_existing med id og høy confidence, og fyller defaults", () => {
    const parsed = IngredientCanonicalization.parse({
      ...base,
      decision: "match_existing",
      canonicalIngredientId: "ing-gulrot",
    });
    expect(parsed.decision).toBe("match_existing");
    expect(parsed.aliasesToAdd).toEqual([]);
    expect(parsed.categories).toEqual([]);
    expect(parsed.reviewFlags).toEqual([]);
  });

  it("avviser match_existing uten canonicalIngredientId", () => {
    const result = IngredientCanonicalization.safeParse({
      ...base,
      decision: "match_existing",
    });
    expect(result.success).toBe(false);
  });

  it("avviser match_existing under confidence-terskelen (ingen aggressiv merge)", () => {
    const result = IngredientCanonicalization.safeParse({
      ...base,
      decision: "match_existing",
      canonicalIngredientId: "ing-gulrot",
      mergeConfidence: MIN_MERGE_CONFIDENCE - 0.01,
    });
    expect(result.success).toBe(false);
  });

  it("krever proposedNameNb ved create_new", () => {
    const ok = IngredientCanonicalization.safeParse({
      ...base,
      decision: "create_new",
      proposedNameNb: "Korianderblad",
      categories: ["krydder_urter"],
      mergeConfidence: 0.4,
    });
    expect(ok.success).toBe(true);

    const missing = IngredientCanonicalization.safeParse({
      ...base,
      decision: "create_new",
      mergeConfidence: 0.4,
    });
    expect(missing.success).toBe(false);
  });

  it("håndhever en strengere kaller-terskel på validering", () => {
    const strict = ingredientCanonicalizationSchema(0.9);
    const match = {
      ...base,
      decision: "match_existing" as const,
      canonicalIngredientId: "ing-gulrot",
      mergeConfidence: 0.8,
    };
    // Over domeneterskelen (0.7), men under kaller-terskelen (0.9).
    expect(IngredientCanonicalization.safeParse(match).success).toBe(true);
    expect(strict.safeParse(match).success).toBe(false);
  });

  it("tillater needs_review med lav confidence og review-flagg", () => {
    const parsed = IngredientCanonicalization.parse({
      decision: "needs_review",
      mergeConfidence: 0.2,
      mergeReason: "Mulig forveksling mellom chiliflak og chilipulver.",
      reviewFlags: ["mulig_feilidentitet"],
    });
    expect(parsed.reviewFlags).toContain("mulig_feilidentitet");
  });
});

describe("RecipeCanonicalizationResult (batch, ADR 0056)", () => {
  const matchDecision = {
    recipeIngredientId: "ing-gulrot",
    decision: "match_existing" as const,
    canonicalIngredientId: "ing-mvt-gulrot",
    mergeConfidence: 0.95,
    mergeReason: "Samme råvare.",
  };
  const createDecision = {
    recipeIngredientId: "ing-misopaste",
    decision: "create_new" as const,
    proposedNameNb: "misopaste",
    categories: ["annet" as const],
    mergeConfidence: 0.9,
    mergeReason: "Finnes ikke i korpuset.",
  };

  it("validerer en batch med match + create_new", () => {
    const parsed = RecipeCanonicalizationResult.parse({
      decisions: [matchDecision, createDecision],
    });
    expect(parsed.decisions).toHaveLength(2);
  });

  it("håndhever merge-terskelen per element", () => {
    const result = RecipeCanonicalizationResult.safeParse({
      decisions: [{ ...matchDecision, mergeConfidence: 0.5 }],
    });
    expect(result.success).toBe(false);
  });

  it("avviser create_new uten kategori (Ingredient-utkastet trenger den)", () => {
    const result = RecipeCanonicalizationResult.safeParse({
      decisions: [{ ...createDecision, categories: [] }],
    });
    expect(result.success).toBe(false);
  });

  it("avviser duplikate avgjørelser for samme referanse", () => {
    const result = RecipeCanonicalizationResult.safeParse({
      decisions: [matchDecision, { ...matchDecision }],
    });
    expect(result.success).toBe(false);
  });

  it("håndhever en strengere kaller-terskel", () => {
    const strict = recipeCanonicalizationResultSchema(0.99);
    expect(strict.safeParse({ decisions: [matchDecision] }).success).toBe(false);
  });
});

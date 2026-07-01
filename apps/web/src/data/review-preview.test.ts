import { describe, expect, it } from "vitest";
import {
  Recipe,
  ReviewResolution,
  Score,
  detectRecipeShapeReviewIssues,
  type RecipeIngredient,
  type ReviewResolutionAction,
} from "@etisk-mat/domain";
import {
  buildResolutionPreview,
  diffIngredientLines,
  diffScores,
  formatIngredientLine,
} from "./review-preview";

const TS = "2026-06-25T00:00:00.000Z";
const NOW = "2026-07-01T12:00:00.000Z";

function makeRecipe(ingredients: RecipeIngredient[]): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Testrett",
    slug: "testrett",
    servings: 2,
    ingredients,
    equipment: ["Kjele", "Stavmikser"],
    steps: ["Kok alt."],
    source: {
      id: "srcmeta-test",
      sourceRecordId: "src-test",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: TS,
    },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

function line(partial: Partial<RecipeIngredient> & { ingredientId: string }): RecipeIngredient {
  return { optional: false, ...partial } as RecipeIngredient;
}

function resolution(
  issueId: string,
  action: ReviewResolutionAction,
  extra: Record<string, unknown> = {},
): ReviewResolution {
  return ReviewResolution.parse({
    id: `res-${issueId}`,
    issueId,
    action,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });
}

/** Enkelt id→navn-oppslag som ikke krever korpuset (holder testene raske og deterministiske). */
const nameOf = (id: string) => ({ "ing-salt": "salt", "ing-olje": "solsikkeolje" })[id] ?? id;

function score(dimension: Score["dimension"], value: number): Score {
  return Score.parse({
    subjectType: "recipe",
    subjectId: "recipe-test",
    dimension,
    basis: "per_serving",
    value,
    confidence: 0.8,
    formulaVersion: "test@1.0.0",
    computedAt: TS,
    explanation: { summary: "x", factors: [], caveats: [], evidenceIds: [] },
    isExampleData: false,
  });
}

describe("formatIngredientLine", () => {
  it("viser uspesifisert mengde eksplisitt", () => {
    const l = line({ ingredientId: "ing-salt", unspecifiedQuantity: true });
    expect(formatIngredientLine(l, nameOf)).toBe("salt: uspesifisert mengde");
  });

  it("viser mengde + enhet + notat", () => {
    const l = line({ ingredientId: "ing-olje", displayQuantity: 30, displayUnit: "ml", note: "romtemperert" });
    expect(formatIngredientLine(l, nameOf)).toBe("solsikkeolje: 30 ml (romtemperert)");
  });

  it("bruker telt delenhet-etikett for stk", () => {
    const l = line({ ingredientId: "ing-x", displayQuantity: 2, displayUnit: "stk", countedUnit: "fedd" });
    expect(formatIngredientLine(l, nameOf)).toBe("ing-x: 2 fedd");
  });
});

describe("diffIngredientLines", () => {
  it("finner endret linje på plass", () => {
    const before = [line({ ingredientId: "ing-salt", unspecifiedQuantity: true })];
    const after = [line({ ingredientId: "ing-salt", displayQuantity: 4, displayUnit: "g" })];
    const changes = diffIngredientLines(before, after, nameOf);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "changed" });
    expect(changes[0]?.after).toContain("4 g");
  });

  it("finner fjernet linje ved ulik lengde", () => {
    const before = [
      line({ ingredientId: "ing-salt", displayQuantity: 4, displayUnit: "g" }),
      line({ ingredientId: "ing-olje", displayQuantity: 30, displayUnit: "ml" }),
    ];
    const after = [before[0]!];
    const changes = diffIngredientLines(before, after, nameOf);
    expect(changes).toEqual([{ kind: "removed", before: "solsikkeolje: 30 ml" }]);
  });

  it("gir tom diff når ingenting endres", () => {
    const before = [line({ ingredientId: "ing-salt", displayQuantity: 4, displayUnit: "g" })];
    expect(diffIngredientLines(before, before, nameOf)).toEqual([]);
  });
});

describe("diffScores", () => {
  it("bygger union av dimensjoner med før/etter", () => {
    const before = [score("health", 92), score("environment", 70)];
    const after = [score("health", 90)];
    const diff = diffScores(before, after);
    const health = diff.find((d) => d.dimension === "health");
    const env = diff.find((d) => d.dimension === "environment");
    expect(health).toMatchObject({ before: 92, after: 90 });
    // Miljø forsvant (ikke vurdert etter) ⇒ after = null.
    expect(env).toMatchObject({ before: 70, after: null });
  });
});

describe("buildResolutionPreview", () => {
  it("set_quantity: viser før→etter-linje og at handlingen tar", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const preview = buildResolutionPreview({
      recipe,
      issue: issue!,
      resolution: resolution(issue!.id, "set_quantity", {
        structuredPayload: { displayQuantity: 4, displayUnit: "g" },
      }),
      now: NOW,
      nameOf,
    });
    expect(preview.applied).toBe(true);
    expect(preview.ingredientChanges).toHaveLength(1);
    expect(preview.ingredientChanges[0]?.before).toContain("uspesifisert");
    expect(preview.ingredientChanges[0]?.after).toContain("4 g");
    // Recipe-muterende ⇒ skår-preview kjøres (kan være tom liste for ukjent ingrediens, men ikke null).
    expect(preview.scoreChanges).not.toBeNull();
  });

  it("ugyldig set_quantity: applied=false med grunn og ingen endring", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const preview = buildResolutionPreview({
      recipe,
      issue: issue!,
      resolution: resolution(issue!.id, "set_quantity", {
        structuredPayload: { displayQuantity: -3, displayUnit: "g" },
      }),
      now: NOW,
      nameOf,
    });
    expect(preview.applied).toBe(false);
    expect(preview.reason).toBeTruthy();
    expect(preview.ingredientChanges).toEqual([]);
    expect(preview.scoreChanges).toBeNull();
  });

  it("dismiss: applied=true, ingen oppskriftsendring, note og ingen skår-preview", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const preview = buildResolutionPreview({
      recipe,
      issue: issue!,
      resolution: resolution(issue!.id, "dismiss"),
      now: NOW,
      nameOf,
    });
    expect(preview.applied).toBe(true);
    expect(preview.ingredientChanges).toEqual([]);
    expect(preview.scoreChanges).toBeNull();
    expect(preview.note).toBeTruthy();
  });
});

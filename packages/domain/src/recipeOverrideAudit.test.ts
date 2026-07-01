import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "./recipe";
import {
  RecipeOverrideAuditEntry,
  buildRecipeOverrideAuditEntry,
  overrideAuditEntriesForRecipe,
  planOverrideUndo,
} from "./recipeOverrideAudit";

const gLine = (id: string, grams: number): RecipeIngredient =>
  ({
    ingredientId: id,
    displayQuantity: grams,
    displayUnit: "g",
    canonicalQuantity: grams,
    canonicalUnit: "g",
  }) as RecipeIngredient;

const entry = (
  overrides: Partial<Parameters<typeof RecipeOverrideAuditEntry.parse>[0]> = {},
): RecipeOverrideAuditEntry =>
  RecipeOverrideAuditEntry.parse({
    id: "aud-1",
    recipeId: "recipe-x",
    event: "applied",
    ingredients: [gLine("ing-a", 100)],
    recordedAt: "2026-07-01T10:00:00.000Z",
    ...overrides,
  });

describe("buildRecipeOverrideAuditEntry", () => {
  it("bygger en applied-rad med snapshot + forrige liste", () => {
    const built = buildRecipeOverrideAuditEntry(
      {
        recipeId: "recipe-x",
        ingredients: [gLine("ing-a", 150)],
        previousIngredients: [gLine("ing-a", 100)],
        updatedBy: "admin@example.com",
      },
      "applied",
      { id: "aud-1", now: "2026-07-01T10:00:00.000Z" },
    );
    expect(built.event).toBe("applied");
    expect(built.ingredients[0]?.displayQuantity).toBe(150);
    expect(built.previousIngredients?.[0]?.displayQuantity).toBe(100);
    expect(built.updatedBy).toBe("admin@example.com");
  });

  it("utelater previousIngredients når det ikke fantes noe overlegg fra før", () => {
    const built = buildRecipeOverrideAuditEntry(
      { recipeId: "recipe-x", ingredients: [gLine("ing-a", 100)] },
      "applied",
      { id: "aud-1", now: "2026-07-01T10:00:00.000Z" },
    );
    expect(built.previousIngredients).toBeUndefined();
  });

  it("utelater blankt updatedBy", () => {
    const built = buildRecipeOverrideAuditEntry(
      { recipeId: "recipe-x", ingredients: [gLine("ing-a", 100)], updatedBy: "  " },
      "undone",
      { id: "aud-2", now: "2026-07-01T11:00:00.000Z" },
    );
    expect(built.updatedBy).toBeUndefined();
  });
});

describe("overrideAuditEntriesForRecipe", () => {
  it("filtrerer på oppskrift og sorterer nyeste først (parset instant)", () => {
    const entries = [
      entry({ id: "a", recordedAt: "2026-07-01T10:00:00.000Z" }),
      entry({ id: "b", recordedAt: "2026-07-01T12:00:00.000Z" }),
      entry({ id: "c", recipeId: "recipe-y", recordedAt: "2026-07-01T13:00:00.000Z" }),
    ];
    const result = overrideAuditEntriesForRecipe(entries, "recipe-x");
    expect(result.map((e) => e.id)).toEqual(["b", "a"]);
  });
});

describe("planOverrideUndo", () => {
  it("null når historikken er tom", () => {
    expect(planOverrideUndo([])).toBeNull();
  });

  it("null når nyeste hendelse allerede er angret", () => {
    expect(planOverrideUndo([entry({ event: "undone" })])).toBeNull();
  });

  it("gjenoppretter forrige liste når nyeste er applied", () => {
    const plan = planOverrideUndo([
      entry({ id: "b", event: "applied", previousIngredients: [gLine("ing-a", 100)] }),
    ]);
    expect(plan?.restoreTo?.[0]?.displayQuantity).toBe(100);
    expect(plan?.undone.id).toBe("b");
  });

  it("restoreTo = null (slett overlegget) når den angrede redigeringen var den første", () => {
    const plan = planOverrideUndo([entry({ id: "b", event: "applied" })]);
    expect(plan?.restoreTo).toBeNull();
  });
});

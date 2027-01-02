import { describe, expect, it } from "vitest";
import {
  buildRecipeVisibilityIndex,
  isRecipeSlugVisible,
  RecipeAdminState,
} from "./recipeAdminState";

const now = "2026-06-15T10:00:00.000Z";

describe("RecipeAdminState", () => {
  it("validerer en gyldig overleggspost", () => {
    const parsed = RecipeAdminState.parse({
      recipeSlug: "ovnsbakte-poteter",
      state: "hidden",
      createdAt: now,
      updatedAt: now,
    });
    expect(parsed.state).toBe("hidden");
  });

  it("avviser ukjent tilstand", () => {
    expect(() =>
      RecipeAdminState.parse({
        recipeSlug: "x",
        state: "archived",
        createdAt: now,
        updatedAt: now,
      }),
    ).toThrow();
  });
});

describe("buildRecipeVisibilityIndex / isRecipeSlugVisible", () => {
  const index = buildRecipeVisibilityIndex([
    { recipeSlug: "skjult", state: "hidden", createdAt: now, updatedAt: now },
    { recipeSlug: "slettet", state: "deleted", createdAt: now, updatedAt: now },
  ]);

  it("sorterer slugs i skjult/slettet", () => {
    expect(index.hidden.has("skjult")).toBe(true);
    expect(index.deleted.has("slettet")).toBe(true);
  });

  it("skjuler både skjulte og slettede oppskrifter", () => {
    expect(isRecipeSlugVisible("skjult", index)).toBe(false);
    expect(isRecipeSlugVisible("slettet", index)).toBe(false);
  });

  it("skjuler en oppskrift som er tatt ut av bruk, også når redaktøren bare har skjult den", () => {
    const withdrawn = buildRecipeVisibilityIndex(
      [{ recipeSlug: "osteomelett", state: "hidden", createdAt: now, updatedAt: now }],
      ["osteomelett"],
    );
    expect(isRecipeSlugVisible("osteomelett", withdrawn)).toBe(false);
    expect(withdrawn.deleted.has("osteomelett")).toBe(true);
  });

  it("viser oppskrifter uten overlegg", () => {
    expect(isRecipeSlugVisible("vanlig", index)).toBe(true);
  });
});

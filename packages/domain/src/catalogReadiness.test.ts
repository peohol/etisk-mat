import { describe, expect, it } from "vitest";
import type { Recipe } from "./recipe";
import { catalogReadiness, heldRecipeIds } from "./catalogReadiness";

/** Guacamole bruker pico de gallo, som bruker en saus. */
const recipe = (id: string, subRecipeId?: string, status = "published") =>
  ({
    id,
    status,
    categories: { meals: [], servingRoles: ["hovedrett"], dishTypes: [] },
    ingredients: [{ ingredientId: "ing-tomat" }, { ingredientId: "ing-x", subRecipeId }],
  }) as unknown as Recipe;

const recipes = (...list: Recipe[]) => new Map(list.map((item) => [item.id, item]));
const recipesById = recipes(recipe("guacamole", "pico"), recipe("pico", "saus"), recipe("saus"));
const all = new Set(["guacamole", "pico", "saus"]);

describe("catalogReadiness", () => {
  it("er klar med alle underoppskriftene, også de nøstede", () => {
    expect(catalogReadiness("guacamole", { recipesById, allowlist: all })).toEqual({
      status: "ready",
      recipeIds: ["guacamole", "pico", "saus"],
    });
  });

  it("navngir underoppskriften som ikke er på allowlisten, holdt tilbake, uferdig eller borte", () => {
    const waiting = { status: "waiting_for_sub_recipe", waitingFor: ["saus"] };
    const without = new Set(["guacamole", "pico"]);
    const draft = recipes(
      recipe("guacamole", "pico"),
      recipe("pico", "saus"),
      recipe("saus", undefined, "draft"),
    );
    const missing = recipes(recipe("guacamole", "pico"), recipe("pico", "saus"));
    for (const gate of [
      { recipesById, allowlist: without },
      { recipesById, allowlist: all, heldRecipeIds: new Set(["saus"]) },
      { recipesById: draft, allowlist: all },
      { recipesById: missing, allowlist: all },
    ]) {
      expect(catalogReadiness("guacamole", gate)).toEqual(waiting);
    }
  });

  it("sier først fra om retten selv", () => {
    const status = (id: string, gate = {}) =>
      catalogReadiness(id, { recipesById, allowlist: new Set(["pico"]), ...gate }).status;
    expect(status("ukjent")).toBe("not_found");
    expect(status("guacamole")).toBe("not_allowlisted");
    expect(status("pico", { heldRecipeIds: new Set(["pico"]) })).toBe("not_published");
  });

  it("stopper på en sirkel", () => {
    const circular = recipes(recipe("a", "b"), recipe("b", "a"));
    expect(catalogReadiness("a", { recipesById: circular }).status).toBe("ready");
  });
});

describe("heldRecipeIds", () => {
  it("gir oppskriftene uten en publisert kandidat", () => {
    expect(
      heldRecipeIds([
        { recipeId: "guacamole", status: "published" },
        { recipeId: "pico", status: "needs_review" },
        { recipeId: "suppe", status: "scored" },
        { recipeId: "suppe", status: "published" },
        { status: "extracted" },
      ]),
    ).toEqual(new Set(["pico"]));
  });
});

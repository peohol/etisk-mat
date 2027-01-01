import { describe, expect, it } from "vitest";
import { SupabaseRecipeAdminStateRepository } from "./recipeAdminStateRepository";
import type { RecipeAdminStateRowStore, SetRecipeVisibilityArgs } from "./recipeAdminStateRow";

/** Reglene ligger i databasefunksjonen og prøves i recipeVisibility.pg.test.ts. Her prøves bare oversettelsen. */
function repository(overrides: Partial<RecipeAdminStateRowStore> = {}) {
  const calls: SetRecipeVisibilityArgs[] = [];
  const store: RecipeAdminStateRowStore = {
    change: async (args) => {
      calls.push(args);
      return { ok: true, changed: true };
    },
    selectAll: async () => [],
    selectHistory: async () => [],
    ...overrides,
  };
  return { repo: new SupabaseRecipeAdminStateRepository(store), calls };
}

describe("SupabaseRecipeAdminStateRepository", () => {
  it("sender handlingen med hvem som gjorde den", async () => {
    const { repo, calls } = repository();
    await repo.change({ slug: "tzatziki", action: "hide", actor: "redaktør" });
    expect(calls).toEqual([
      {
        p_slug: "tzatziki",
        p_action: "hide",
        p_actor: "redaktør",
        p_note: null,
        p_hidden_at: null,
      },
    ]);
  });

  it("gir avslaget videre, og godtar ikke et svar den ikke kjenner", async () => {
    const refused = repository({ change: async () => ({ ok: false, code: "deleted" }) });
    expect(
      await refused.repo.change({ slug: "x", action: "restore", hiddenAt: "2027-01-01T00:00:00Z" }),
    ).toEqual({
      ok: false,
      code: "deleted",
    });
    const unknown = repository({ change: async () => null });
    await expect(unknown.repo.change({ slug: "x", action: "hide" })).rejects.toThrow();
  });
});

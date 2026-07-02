import { describe, expect, it } from "vitest";
import { RepositoryValidationError } from "../errors";
import { SupabaseRecipeOverrideRepository } from "./recipeOverrideRepository";
import type { RecipeOverrideRow, RecipeOverrideRowStore } from "./recipeOverrideRow";

interface FakeStore extends RecipeOverrideRowStore {
  upsertCalls: unknown[];
  deleteCalls: string[];
  setStored(rows: RecipeOverrideRow[]): void;
}

function makeStore(): FakeStore {
  const upsertCalls: unknown[] = [];
  const deleteCalls: string[] = [];
  let stored: RecipeOverrideRow[] = [];
  return {
    upsertCalls,
    deleteCalls,
    setStored(rows) {
      stored = rows;
    },
    async upsertOverride(override) {
      upsertCalls.push(override);
    },
    async deleteOverride(recipeId) {
      deleteCalls.push(recipeId);
    },
    async selectAll() {
      return stored;
    },
    async selectByRecipeId(recipeId) {
      return stored.find((row) => row.recipe_id === recipeId) ?? null;
    },
  };
}

const repo = (store: RecipeOverrideRowStore) => new SupabaseRecipeOverrideRepository(store);

/** En gyldig RecipeIngredient (g har deterministisk omregning → kanonisk mengde/enhet kreves). */
const line = (ingredientId: string, grams: number) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g" as const,
  canonicalQuantity: grams,
  canonicalUnit: "g" as const,
});

const override = {
  recipeId: "recipe-eggerore",
  ingredients: [line("ing-egg", 150), line("ing-mvt-smor", 20)],
  updatedBy: "admin@etiskmat.no",
};

describe("SupabaseRecipeOverrideRepository", () => {
  it("validerer og lagrer (upsert) et overlegg", async () => {
    const store = makeStore();
    const result = await repo(store).upsert(override);
    expect(result.recipeId).toBe("recipe-eggerore");
    expect(result.ingredients).toHaveLength(2);
    expect(store.upsertCalls).toHaveLength(1);
  });

  it("avviser et overlegg uten ingredienser (min 1)", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({ recipeId: "recipe-x", ingredients: [] }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("avviser en ugyldig ingredienslinje (RecipeIngredient-invariant)", async () => {
    const store = makeStore();
    await expect(
      // g uten kanonisk mengde/enhet bryter ADR-omregningskravet.
      repo(store).upsert({
        recipeId: "recipe-x",
        ingredients: [{ ingredientId: "ing-egg", displayQuantity: 100, displayUnit: "g" }],
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("sletter et overlegg via store", async () => {
    const store = makeStore();
    await repo(store).delete("recipe-eggerore");
    expect(store.deleteCalls).toEqual(["recipe-eggerore"]);
  });

  it("leser og mapper lagrede rader til RecipeOverride", async () => {
    const store = makeStore();
    store.setStored([
      {
        recipe_id: "recipe-eggerore",
        ingredients: [line("ing-egg", 150)],
        presentation: null,
        updated_by: "admin@etiskmat.no",
        created_at: "2026-06-29T00:00:00Z",
        updated_at: "2026-06-29T00:00:00Z",
      },
    ]);
    const all = await repo(store).list();
    expect(all).toHaveLength(1);
    expect(all[0]?.recipeId).toBe("recipe-eggerore");
    expect(all[0]?.updatedBy).toBe("admin@etiskmat.no");
    // presentation null → utelatt i domeneobjektet.
    expect(all[0]?.presentation).toBeUndefined();
  });

  it("findByRecipeId returnerer overlegget, eller null", async () => {
    const store = makeStore();
    store.setStored([
      {
        recipe_id: "recipe-eggerore",
        ingredients: [line("ing-egg", 150)],
        presentation: { equipment: ["stekepanne"] },
        updated_by: null,
        created_at: "2026-06-29T00:00:00Z",
        updated_at: "2026-06-29T00:00:00Z",
      },
    ]);
    expect((await repo(store).findByRecipeId("recipe-eggerore"))?.recipeId).toBe("recipe-eggerore");
    // updated_by null → utelatt i domeneobjektet; presentasjonen (ADR 0152) mappes med.
    expect((await repo(store).findByRecipeId("recipe-eggerore"))?.updatedBy).toBeUndefined();
    expect(
      (await repo(store).findByRecipeId("recipe-eggerore"))?.presentation?.equipment,
    ).toEqual(["stekepanne"]);
    expect(await repo(store).findByRecipeId("recipe-finnes-ikke")).toBeNull();
  });
});

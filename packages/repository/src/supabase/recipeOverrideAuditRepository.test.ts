import { describe, expect, it } from "vitest";
import { SupabaseRecipeOverrideAuditRepository } from "./recipeOverrideAuditRepository";
import type {
  RecipeOverrideAuditRow,
  RecipeOverrideAuditRowStore,
} from "./recipeOverrideAuditRow";
import { RepositoryError, RepositoryValidationError } from "../errors";

const UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const ing = (grams: number) => ({
  ingredientId: "ing-a",
  displayQuantity: grams,
  displayUnit: "g",
  canonicalQuantity: grams,
  canonicalUnit: "g",
});

/** Fake append-only store: insert legger til en rad; ingen update/delete. */
class FakeStore implements RecipeOverrideAuditRowStore {
  readonly rows: RecipeOverrideAuditRow[] = [];
  async insert(row: RecipeOverrideAuditRow): Promise<void> {
    this.rows.push(row);
  }
  async selectByRecipe(recipeId: string): Promise<RecipeOverrideAuditRow[]> {
    return this.rows.filter((r) => r.recipe_id === recipeId);
  }
  async selectAll(): Promise<RecipeOverrideAuditRow[]> {
    return [...this.rows];
  }
}

function repo(): { repo: SupabaseRecipeOverrideAuditRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseRecipeOverrideAuditRepository(store), store };
}

describe("SupabaseRecipeOverrideAuditRepository", () => {
  it("append validerer og skriver en hendelse med snapshot (jsonb tur-retur)", async () => {
    const { repo: r, store } = repo();
    const saved = await r.append({
      id: UUID_A,
      recipeId: "recipe-eggerore",
      event: "applied",
      ingredients: [ing(150)],
      previousIngredients: [ing(100)],
      updatedBy: "admin@example.com",
      recordedAt: "2026-07-01T10:00:00.000Z",
    });
    expect(saved.event).toBe("applied");
    expect(store.rows).toHaveLength(1);
    const storedPrevious = store.rows[0]?.previous_ingredients as { displayQuantity: number }[];
    expect(storedPrevious[0]?.displayQuantity).toBe(100);
    const list = await r.listByRecipe("recipe-eggerore");
    expect(list[0]?.ingredients[0]?.displayQuantity).toBe(150);
    expect(list[0]?.previousIngredients?.[0]?.displayQuantity).toBe(100);
  });

  it("er append-only: flere hendelser for samme oppskrift beholdes, nyeste først", async () => {
    const { repo: r } = repo();
    await r.append({
      id: UUID_A,
      recipeId: "recipe-x",
      event: "applied",
      ingredients: [ing(100)],
      recordedAt: "2026-07-01T10:00:00.000Z",
    });
    await r.append({
      id: UUID_B,
      recipeId: "recipe-x",
      event: "undone",
      ingredients: [ing(100)],
      recordedAt: "2026-07-01T12:00:00.000Z",
    });
    const list = await r.listByRecipe("recipe-x");
    expect(list.map((e) => e.event)).toEqual(["undone", "applied"]);
  });

  it("avviser en ugyldig event", async () => {
    const { repo: r } = repo();
    await expect(
      r.append({
        id: UUID_A,
        recipeId: "recipe-x",
        event: "bogus",
        ingredients: [ing(100)],
        recordedAt: "2026-07-01T10:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("krever UUID på radens id i produksjon", async () => {
    const { repo: r } = repo();
    await expect(
      r.append({
        id: "audit-1",
        recipeId: "recipe-x",
        event: "applied",
        ingredients: [ing(100)],
        recordedAt: "2026-07-01T10:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(RepositoryError);
  });
});

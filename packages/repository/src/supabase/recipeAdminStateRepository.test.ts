import { describe, expect, it } from "vitest";
import { SupabaseRecipeAdminStateRepository } from "./recipeAdminStateRepository";
import type { RecipeAdminStateRow, RecipeAdminStateRowStore } from "./recipeAdminStateRow";
import { RepositoryValidationError } from "../errors";

const TS = "2026-06-15T00:00:00.000Z";

/** Fake store som speiler DB-semantikken: PK på recipe_slug via upsert. */
class FakeStore implements RecipeAdminStateRowStore {
  readonly rows = new Map<string, RecipeAdminStateRow>(); // nøkkel: recipe_slug
  async upsertBySlug(row: RecipeAdminStateRow): Promise<void> {
    this.rows.set(row.recipe_slug, row);
  }
  async selectBySlug(recipeSlug: string): Promise<RecipeAdminStateRow | null> {
    return this.rows.get(recipeSlug) ?? null;
  }
  async selectAll(): Promise<RecipeAdminStateRow[]> {
    return [...this.rows.values()];
  }
  async deleteBySlug(recipeSlug: string): Promise<boolean> {
    return this.rows.delete(recipeSlug);
  }
}

function repo(): { repo: SupabaseRecipeAdminStateRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseRecipeAdminStateRepository(store), store };
}

describe("SupabaseRecipeAdminStateRepository", () => {
  it("setState validerer og lagrer en skjul-tilstand", async () => {
    const { repo: r } = repo();
    const saved = await r.setState({
      recipeSlug: "ovnsbakte-poteter",
      state: "hidden",
      createdAt: TS,
      updatedAt: TS,
    });
    expect(saved.state).toBe("hidden");
    expect((await r.findBySlug("ovnsbakte-poteter"))?.state).toBe("hidden");
  });

  it("setState erstatter forrige tilstand for samme oppskrift (skjult → slettet)", async () => {
    const { repo: r, store } = repo();
    await r.setState({ recipeSlug: "x", state: "hidden", createdAt: TS, updatedAt: TS });
    await r.setState({ recipeSlug: "x", state: "deleted", createdAt: TS, updatedAt: TS });
    expect(store.rows.size).toBe(1);
    expect((await r.findBySlug("x"))?.state).toBe("deleted");
  });

  it("avviser ukjent tilstand", async () => {
    const { repo: r } = repo();
    await expect(
      r.setState({ recipeSlug: "x", state: "archived", createdAt: TS, updatedAt: TS }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("list + deleteBySlug (gjenopprett)", async () => {
    const { repo: r } = repo();
    await r.setState({ recipeSlug: "skjult", state: "hidden", createdAt: TS, updatedAt: TS });
    expect(await r.list()).toHaveLength(1);
    expect(await r.deleteBySlug("skjult")).toBe(true);
    expect(await r.list()).toHaveLength(0);
  });
});

import { describe, expect, it } from "vitest";
import { SupabaseIngredientAdminStateRepository } from "./ingredientAdminStateRepository";
import type {
  IngredientAdminStateRow,
  IngredientAdminStateRowStore,
} from "./ingredientAdminStateRow";
import { RepositoryValidationError } from "../errors";

const TS = "2026-07-05T00:00:00.000Z";

/**
 * Fake store som speiler DB-semantikken: PK på ingredient_key via upsert med `ignoreDuplicates`
 * (samme som `createSupabaseIngredientAdminStateStore`) – en rad som alt finnes IGNORERES, så
 * `created_at` aldri skyves fremover av et nytt slett-forsøk.
 */
class FakeStore implements IngredientAdminStateRowStore {
  readonly rows = new Map<string, IngredientAdminStateRow>(); // nøkkel: ingredient_key
  async upsertByKey(row: IngredientAdminStateRow): Promise<void> {
    if (this.rows.has(row.ingredient_key)) return;
    this.rows.set(row.ingredient_key, row);
  }
  async deleteByKey(ingredientKey: string): Promise<void> {
    this.rows.delete(ingredientKey);
  }
  async selectAll(): Promise<IngredientAdminStateRow[]> {
    return [...this.rows.values()];
  }
}

function repo(): { repo: SupabaseIngredientAdminStateRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseIngredientAdminStateRepository(store), store };
}

describe("SupabaseIngredientAdminStateRepository", () => {
  it("markDeleted validerer og lagrer overlegget", async () => {
    const { repo: r } = repo();
    const saved = await r.markDeleted({ ingredientKey: "ing-mvt-yoghurt", createdAt: TS });
    expect(saved.ingredientKey).toBe("ing-mvt-yoghurt");
    expect(await r.list()).toHaveLength(1);
  });

  it("markDeleted er idempotent (samme nøkkel = samme rad, created_at skyves ikke fremover)", async () => {
    const { repo: r, store } = repo();
    await r.markDeleted({ ingredientKey: "ing-pico-de-gallo", createdAt: TS });
    await r.markDeleted({
      ingredientKey: "ing-pico-de-gallo",
      createdAt: "2026-07-06T00:00:00.000Z",
    });
    expect(store.rows.size).toBe(1);
    expect(store.rows.get("ing-pico-de-gallo")?.created_at).toBe(TS);
  });

  it("restore fjerner bare den ene slettingen, og er idempotent", async () => {
    const { repo: r } = repo();
    await r.markDeleted({ ingredientKey: "ing-mvt-yoghurt", createdAt: TS });
    await r.markDeleted({ ingredientKey: "ing-pico-de-gallo", createdAt: TS });
    await r.restore("ing-mvt-yoghurt");
    await r.restore("ing-mvt-yoghurt");
    expect((await r.list()).map((s) => s.ingredientKey)).toEqual(["ing-pico-de-gallo"]);
  });

  it("avviser ugyldig input", async () => {
    const { repo: r } = repo();
    await expect(r.markDeleted({ ingredientKey: "", createdAt: TS })).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
  });

  it("list gir alle slettede ingredienser", async () => {
    const { repo: r } = repo();
    await r.markDeleted({ ingredientKey: "ing-mvt-yoghurt", createdAt: TS });
    await r.markDeleted({ ingredientKey: "ing-pico-de-gallo", createdAt: TS });
    const keys = (await r.list()).map((s) => s.ingredientKey).sort();
    expect(keys).toEqual(["ing-mvt-yoghurt", "ing-pico-de-gallo"]);
  });
});

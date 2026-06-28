import { describe, expect, it } from "vitest";
import { RepositoryError, RepositoryValidationError } from "../errors";
import { SupabaseIngredientSubstitutionRepository } from "./ingredientSubstitutionRepository";
import type {
  IngredientSubstitutionRow,
  IngredientSubstitutionRowStore,
} from "./ingredientSubstitutionRow";

interface FakeStore extends IngredientSubstitutionRowStore {
  calls: { recipeId: string; substitutions: unknown[] }[];
  appendCalls: { recipeId: string; substitution: unknown }[];
  deleteCalls: { recipeId: string; substitutionId: string }[];
  setStored(rows: IngredientSubstitutionRow[]): void;
}

function makeStore(ingredientPositions: number[]): FakeStore {
  const calls: FakeStore["calls"] = [];
  const appendCalls: FakeStore["appendCalls"] = [];
  const deleteCalls: FakeStore["deleteCalls"] = [];
  let stored: IngredientSubstitutionRow[] = [];
  return {
    calls,
    appendCalls,
    deleteCalls,
    setStored(rows) {
      stored = rows;
    },
    async replaceSubstitutions(recipeId, substitutions) {
      calls.push({ recipeId, substitutions });
    },
    async addSubstitution(recipeId, substitution) {
      appendCalls.push({ recipeId, substitution });
    },
    async deleteSubstitution(recipeId, substitutionId) {
      deleteCalls.push({ recipeId, substitutionId });
    },
    async selectByRecipeId() {
      return stored;
    },
    async selectIngredientPositions() {
      return ingredientPositions;
    },
  };
}

// Fixture-policy så lesbare id-er (ikke UUID) passerer i test.
function repo(store: IngredientSubstitutionRowStore): SupabaseIngredientSubstitutionRepository {
  return new SupabaseIngredientSubstitutionRepository(store, { context: { environment: "test" } });
}

const source = {
  id: "src-sub-1",
  sourceType: "manual_entry" as const,
  title: "Redaksjonell substitusjon",
  retrievedAt: "2026-06-28T10:00:00Z",
};

const substitution = {
  id: "sub-1",
  recipeId: "recipe-kake",
  recipeIngredientPosition: 3,
  alternatives: [{ ingredientId: "ing-olivenolje", ratio: 0.8 }],
  rationale: "for en plantebasert variant",
  confidence: 0.7,
  source,
  createdAt: "2026-06-28T10:00:00Z",
  updatedAt: "2026-06-28T10:00:00Z",
};

describe("SupabaseIngredientSubstitutionRepository", () => {
  it("validerer og skriver substitusjonene via store når refererte linjer finnes", async () => {
    const store = makeStore([0, 3]);
    const result = await repo(store).replaceForRecipe("recipe-kake", [substitution]);

    expect(result).toHaveLength(1);
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0]?.recipeId).toBe("recipe-kake");
    // Defaults satt av domeneskjemaet.
    expect(result[0]?.status).toBe("draft");
    expect(result[0]?.isExampleData).toBe(false);
  });

  it("avviser substitusjon som refererer en ingredienslinje som ikke finnes", async () => {
    const store = makeStore([0, 1]); // posisjon 3 mangler
    await expect(
      repo(store).replaceForRecipe("recipe-kake", [substitution]),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.calls).toHaveLength(0);
  });

  it("avviser ugyldig substitusjon (confidence utenfor [0,1])", async () => {
    const store = makeStore([0, 3]);
    await expect(
      repo(store).replaceForRecipe("recipe-kake", [{ ...substitution, confidence: 1.5 }]),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.calls).toHaveLength(0);
  });

  it("avviser substitusjon som tilhører en annen oppskrift", async () => {
    const store = makeStore([0, 3]);
    await expect(
      repo(store).replaceForRecipe("recipe-annen", [substitution]),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.calls).toHaveLength(0);
  });

  it("avviser duplisert substitusjons-id", async () => {
    const store = makeStore([0, 3]);
    await expect(
      repo(store).replaceForRecipe("recipe-kake", [
        substitution,
        { ...substitution, recipeIngredientPosition: 0 },
      ]),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.calls).toHaveLength(0);
  });

  it("skriver et tomt sett uten å pre-sjekke linjer", async () => {
    const store = makeStore([]);
    const result = await repo(store).replaceForRecipe("recipe-kake", []);
    expect(result).toHaveLength(0);
    expect(store.calls).toHaveLength(1);
  });

  it("addForRecipe validerer og setter inn én substitusjon (samtidighetstrygt append)", async () => {
    const store = makeStore([0, 3]);
    const result = await repo(store).addForRecipe("recipe-kake", substitution);
    expect(result.id).toBe("sub-1");
    expect(store.appendCalls).toHaveLength(1);
    expect(store.appendCalls[0]?.recipeId).toBe("recipe-kake");
    // Append bruker IKKE replace-stien (ingen les-endre-skriv).
    expect(store.calls).toHaveLength(0);
  });

  it("addForRecipe avviser substitusjon for en annen oppskrift", async () => {
    const store = makeStore([0, 3]);
    await expect(repo(store).addForRecipe("recipe-annen", substitution)).rejects.toBeInstanceOf(
      RepositoryError,
    );
    expect(store.appendCalls).toHaveLength(0);
  });

  it("addForRecipe avviser ugyldig substitusjon", async () => {
    const store = makeStore([0, 3]);
    await expect(
      repo(store).addForRecipe("recipe-kake", { ...substitution, confidence: 9 }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.appendCalls).toHaveLength(0);
  });

  it("deleteForRecipe sletter atomisk via store (ingen les-endre-skriv)", async () => {
    const store = makeStore([]);
    await repo(store).deleteForRecipe("recipe-kake", "sub-1");
    expect(store.deleteCalls).toEqual([{ recipeId: "recipe-kake", substitutionId: "sub-1" }]);
    expect(store.calls).toHaveLength(0);
  });

  it("leser og mapper lagrede rader til IngredientSubstitution", async () => {
    const store = makeStore([]);
    store.setStored([
      {
        id: "sub-1",
        recipe_id: "recipe-kake",
        recipe_ingredient_position: 3,
        alternatives: [{ ingredientId: "ing-olivenolje", ratio: 0.8 }],
        rationale: "for en plantebasert variant",
        confidence: 0.7,
        source,
        provenance_run_id: null,
        status: "draft",
        is_example_data: false,
        created_at: "2026-06-28T10:00:00Z",
        updated_at: "2026-06-28T10:00:00Z",
      },
    ]);
    const substitutions = await repo(store).listByRecipe("recipe-kake");
    expect(substitutions).toHaveLength(1);
    expect(substitutions[0]?.alternatives[0]?.ingredientId).toBe("ing-olivenolje");
    expect(substitutions[0]?.rationale).toBe("for en plantebasert variant");
  });
});

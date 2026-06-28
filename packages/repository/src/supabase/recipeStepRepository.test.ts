import { describe, expect, it } from "vitest";
import { RepositoryError, RepositoryValidationError } from "../errors";
import { SupabaseRecipeStepRepository } from "./recipeStepRepository";
import type { RecipeStepRow, RecipeStepRowStore } from "./recipeStepRow";

interface FakeStore extends RecipeStepRowStore {
  calls: { recipeId: string; steps: unknown[]; provenanceRunId: string | null }[];
  setStored(rows: RecipeStepRow[]): void;
}

function makeStore(ingredientPositions: number[]): FakeStore {
  const calls: FakeStore["calls"] = [];
  let stored: RecipeStepRow[] = [];
  return {
    calls,
    setStored(rows) {
      stored = rows;
    },
    async replaceSteps(recipeId, steps, provenanceRunId) {
      calls.push({ recipeId, steps, provenanceRunId });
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
function repo(store: RecipeStepRowStore): SupabaseRecipeStepRepository {
  return new SupabaseRecipeStepRepository(store, { context: { environment: "test" } });
}

const gatherStep = {
  id: "recipe-1-step-0",
  order: 0,
  kind: "gather_ingredients",
  text: "Finn frem følgende: 200 g linser, 1 stk løk.",
  ingredientRefs: [{ recipeIngredientPosition: 0 }, { recipeIngredientPosition: 1 }],
};
const cookStep = {
  id: "recipe-1-step-1",
  order: 1,
  kind: "cook",
  text: "Stek i 3 minutter.",
  timer: { durationSeconds: 180, label: "Steking" },
};

describe("SupabaseRecipeStepRepository", () => {
  it("validerer og skriver stegene via store når refererte linjer finnes", async () => {
    const store = makeStore([0, 1]);
    const result = await repo(store).replaceForRecipe("recipe-1", [gatherStep, cookStep], "run-1");

    expect(result).toHaveLength(2);
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0]?.provenanceRunId).toBe("run-1");
    // Defaults satt av domeneskjemaet (equipment/dependsOn).
    expect(result[0]?.equipment).toEqual([]);
    expect(result[1]?.timer?.durationSeconds).toBe(180);
  });

  it("avviser steg som refererer en ingredienslinje som ikke finnes", async () => {
    const store = makeStore([0]); // posisjon 1 mangler
    await expect(repo(store).replaceForRecipe("recipe-1", [gatherStep])).rejects.toBeInstanceOf(
      RepositoryError,
    );
    expect(store.calls).toHaveLength(0);
  });

  it("avviser ugyldig steg (ukjent kind)", async () => {
    const store = makeStore([0, 1]);
    await expect(
      repo(store).replaceForRecipe("recipe-1", [{ ...cookStep, kind: "flambé" }]),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.calls).toHaveLength(0);
  });

  it("avviser duplisert steg-rekkefølge", async () => {
    const store = makeStore([0, 1]);
    await expect(
      repo(store).replaceForRecipe("recipe-1", [
        cookStep,
        { ...cookStep, id: "x", text: "Annet steg." },
      ]),
    ).rejects.toBeInstanceOf(RepositoryError);
  });

  it("leser og mapper lagrede rader til RecipeStep", async () => {
    const store = makeStore([]);
    store.setStored([
      {
        recipe_id: "recipe-1",
        position: 0,
        step_id: "recipe-1-step-0",
        kind: "prep",
        step_text: "Hakk løken.",
        timer: null,
        sensory_cue: null,
        ingredient_refs: [],
        equipment: [],
        depends_on: [],
        provenance_run_id: null,
      },
    ]);
    const steps = await repo(store).listByRecipe("recipe-1");
    expect(steps).toHaveLength(1);
    expect(steps[0]?.kind).toBe("prep");
    expect(steps[0]?.text).toBe("Hakk løken.");
  });
});

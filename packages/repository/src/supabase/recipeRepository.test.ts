import { describe, expect, it } from "vitest";
import { Recipe, SourceMetadata } from "@etisk-mat/domain";
import { SupabaseRecipeRepository } from "./recipeRepository";
import {
  fromRecipeRow,
  toRecipeIngredientRow,
  toRecipeRow,
  type RecipeIngredientRow,
  type RecipeRow,
  type RecipeRowStore,
  type StoredRecipe,
} from "./recipeRow";
import {
  toSourceSnapshotRow,
  type SourceSnapshotRow,
  type SourceSnapshotRowStore,
} from "./sourceSnapshotRow";
import type { IngredientReferenceChecker, ReferenceChecker } from "./referenceChecker";
import type { ProvenanceRunReferenceChecker } from "./provenanceRunReferenceChecker";
import { RepositoryError, RepositoryValidationError } from "../errors";

const RECIPE_UUID = "77777777-7777-4777-8777-777777777777";
const SNAP_UUID = "11111111-1111-4111-8111-111111111111";
const RECORD_UUID = "22222222-2222-4222-8222-222222222222";
const ING1_UUID = "44444444-4444-4444-8444-444444444444";
const ING2_UUID = "88888888-8888-4888-8888-888888888888";
const RUN_UUID = "99999999-9999-4999-8999-999999999999";
const TS = "2026-06-07T00:00:00.000Z";

class FakeRecipeStore implements RecipeRowStore {
  readonly entries = new Map<string, StoredRecipe>();
  async insert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void> {
    this.entries.set(row.id, { row, lines: [...lines] });
  }
  async upsert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void> {
    this.entries.set(row.id, { row, lines: [...lines] });
  }
  async selectById(id: string): Promise<StoredRecipe | null> {
    return this.entries.get(id) ?? null;
  }
  async selectAll(): Promise<StoredRecipe[]> {
    return [...this.entries.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.entries.delete(id);
  }
}

class FakeSnapshotStore implements SourceSnapshotRowStore {
  readonly rows = new Map<string, SourceSnapshotRow>();
  selectByIdCalls = 0;
  async insert(row: SourceSnapshotRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async upsert(row: SourceSnapshotRow): Promise<void> {
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<SourceSnapshotRow | null> {
    this.selectByIdCalls += 1;
    return this.rows.get(id) ?? null;
  }
  async selectAll(): Promise<SourceSnapshotRow[]> {
    return [...this.rows.values()];
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

const approvingChecker: ReferenceChecker = {
  sourceRecordExists: async () => true,
  sourceRecordIsApproved: async () => true,
  sourceSnapshotExists: async () => true,
};

const notApprovedChecker: ReferenceChecker = {
  sourceRecordExists: async () => true,
  sourceRecordIsApproved: async () => false,
  sourceSnapshotExists: async () => true,
};

const ingredientExists: IngredientReferenceChecker = { ingredientExists: async () => true };
const ingredientMissing: IngredientReferenceChecker = { ingredientExists: async () => false };
const provenanceExists: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => true };
const provenanceMissing: ProvenanceRunReferenceChecker = { provenanceRunExists: async () => false };

function sourceInput(): Record<string, unknown> {
  return {
    id: SNAP_UUID,
    sourceRecordId: RECORD_UUID,
    sourceType: "database",
    title: "Eksempel-snapshot",
    retrievedAt: TS,
  };
}

function recipeInput(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    title: "Rød linsegryte",
    slug: "rod-linsegryte",
    servings: 4,
    steps: ["Skyll linsene.", "Kok alt mørt."],
    ingredients: [
      {
        ingredientId: ING1_UUID,
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      },
      {
        ingredientId: ING2_UUID,
        displayQuantity: 2,
        displayUnit: "ts",
        canonicalQuantity: 10,
        canonicalUnit: "ml",
      },
    ],
    source: sourceInput(),
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

function setup(
  opts: {
    checker?: ReferenceChecker;
    environment?: "production" | "fixture";
    ingredients?: IngredientReferenceChecker;
    provenanceRuns?: ProvenanceRunReferenceChecker;
  } = {},
) {
  const {
    checker = approvingChecker,
    environment = "production",
    ingredients = ingredientExists,
    provenanceRuns = provenanceExists,
  } = opts;
  const store = new FakeRecipeStore();
  const snapshots = new FakeSnapshotStore();
  snapshots.rows.set(SNAP_UUID, toSourceSnapshotRow(SourceMetadata.parse(sourceInput())));
  const repo = new SupabaseRecipeRepository(
    store,
    snapshots,
    checker,
    ingredients,
    provenanceRuns,
    {
      context: { environment },
    },
  );
  return { store, snapshots, repo };
}

describe("toRecipeRow / fromRecipeRow", () => {
  it("round-trip med linjer og oppløst kilde", () => {
    const source = SourceMetadata.parse(sourceInput());
    const recipe = Recipe.parse(recipeInput(RECIPE_UUID));
    const row = toRecipeRow(recipe);
    const lines = recipe.ingredients.map(toRecipeIngredientRow);
    expect(row.source_snapshot_id).toBe(SNAP_UUID);
    expect(row.steps).toEqual(["Skyll linsene.", "Kok alt mørt."]);
    expect(fromRecipeRow(row, lines, source)).toEqual(recipe);
  });

  it("round-trip med uspesifisert mengde og seksjoner (ADR 0054)", () => {
    const source = SourceMetadata.parse(sourceInput());
    const recipe = Recipe.parse(
      recipeInput(RECIPE_UUID, {
        ingredients: [
          {
            ingredientId: ING1_UUID,
            displayQuantity: 100,
            displayUnit: "g",
            canonicalQuantity: 100,
            canonicalUnit: "g",
            section: "Tomatsaus",
          },
          {
            ingredientId: ING2_UUID,
            unspecifiedQuantity: true,
            note: "etter behov",
            section: "Tomatsaus",
          },
        ],
      }),
    );
    const lines = recipe.ingredients.map(toRecipeIngredientRow);
    // Uspesifisert mengde lagres som NULL-par (ingen egen kolonne).
    expect(lines[1]?.display_quantity).toBeNull();
    expect(lines[1]?.display_unit).toBeNull();
    expect(lines[1]?.section).toBe("Tomatsaus");
    const restored = fromRecipeRow(toRecipeRow(recipe), lines, source);
    expect(restored).toEqual(recipe);
    expect(restored.ingredients[1]?.unspecifiedQuantity).toBe(true);
  });

  it("round-trip med underoppskrift-referanse (subRecipeId, ADR 0120)", () => {
    const source = SourceMetadata.parse(sourceInput());
    const SUB_UUID = "33333333-3333-4333-8333-333333333333";
    const recipe = Recipe.parse(
      recipeInput(RECIPE_UUID, {
        ingredients: [
          {
            ingredientId: ING1_UUID,
            displayQuantity: 200,
            displayUnit: "g",
            canonicalQuantity: 200,
            canonicalUnit: "g",
            subRecipeId: SUB_UUID,
          },
        ],
      }),
    );
    const lines = recipe.ingredients.map(toRecipeIngredientRow);
    expect(lines[0]?.sub_recipe_id).toBe(SUB_UUID);
    const restored = fromRecipeRow(toRecipeRow(recipe), lines, source);
    expect(restored).toEqual(recipe);
    expect(restored.ingredients[0]?.subRecipeId).toBe(SUB_UUID);
  });

  it("utelater subRecipeId når kolonnen er NULL (vanlig linje)", () => {
    const source = SourceMetadata.parse(sourceInput());
    const recipe = Recipe.parse(recipeInput(RECIPE_UUID));
    const lines = recipe.ingredients.map(toRecipeIngredientRow);
    expect(lines[0]?.sub_recipe_id).toBeNull();
    const restored = fromRecipeRow(toRecipeRow(recipe), lines, source);
    expect(restored.ingredients[0]?.subRecipeId).toBeUndefined();
  });
});

describe("SupabaseRecipeRepository (fakes)", () => {
  it("lagrer en oppskrift atomisk og leser den tilbake (rekkefølge + kilde)", async () => {
    const { repo } = setup();
    const saved = await repo.save(recipeInput(RECIPE_UUID));
    expect(saved.scores).toEqual([]);
    const loaded = await repo.getById(RECIPE_UUID);
    expect(loaded.ingredients).toHaveLength(2);
    expect(loaded.ingredients[1]?.ingredientId).toBe(ING2_UUID);
    expect(loaded.source.id).toBe(SNAP_UUID);
    expect(loaded).toEqual(saved);
  });

  it("avviser fixture-ID under produksjonspolicy", async () => {
    const { repo, store } = setup();
    await expect(repo.save(recipeInput("recipe-1"))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID source.id før snapshot-store kalles", async () => {
    const { repo, snapshots, store } = setup();
    await expect(
      repo.save(recipeInput(RECIPE_UUID, { source: { ...sourceInput(), id: "snap-1" } })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(snapshots.selectByIdCalls).toBe(0);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ikke-UUID ingredientId i en linje, før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(
        recipeInput(RECIPE_UUID, {
          ingredients: [
            {
              ingredientId: "ing-1",
              displayQuantity: 100,
              displayUnit: "g",
              canonicalQuantity: 100,
              canonicalUnit: "g",
            },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser ingredientId som ikke finnes (referanse-pre-sjekk)", async () => {
    const { repo, store } = setup({ ingredients: ingredientMissing });
    await expect(repo.save(recipeInput(RECIPE_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser inkonsistent mengde på en linje (Zod)", async () => {
    const { repo } = setup();
    await expect(
      repo.save(
        recipeInput(RECIPE_UUID, {
          ingredients: [
            {
              ingredientId: ING1_UUID,
              displayQuantity: 1,
              displayUnit: "ss",
              canonicalQuantity: 5,
              canonicalUnit: "ml",
            },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });

  it("avviser oppskrift når lagret snapshot peker på ikke-approved kilde", async () => {
    const { repo, store } = setup({ checker: notApprovedChecker });
    await expect(repo.save(recipeInput(RECIPE_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("etterlater ingen oppskriftsrad hvis lagringen feiler (atomisk kontrakt)", async () => {
    class FailingStore extends FakeRecipeStore {
      override async insert(_row: RecipeRow, _lines: RecipeIngredientRow[]): Promise<void> {
        throw new RepositoryError("simulert linje-feil");
      }
    }
    const store = new FailingStore();
    const snapshots = new FakeSnapshotStore();
    snapshots.rows.set(SNAP_UUID, toSourceSnapshotRow(SourceMetadata.parse(sourceInput())));
    const repo = new SupabaseRecipeRepository(
      store,
      snapshots,
      approvingChecker,
      ingredientExists,
      provenanceExists,
      { context: { environment: "production" } },
    );
    await expect(repo.save(recipeInput(RECIPE_UUID))).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("lagrer oppskrift med provenanceRunId og leser den tilbake", async () => {
    const { repo } = setup();
    const saved = await repo.save(recipeInput(RECIPE_UUID, { provenanceRunId: RUN_UUID }));
    expect(saved.provenanceRunId).toBe(RUN_UUID);
    const loaded = await repo.getById(RECIPE_UUID);
    expect(loaded.provenanceRunId).toBe(RUN_UUID);
  });

  it("tillater utelatt provenanceRunId", async () => {
    const { repo } = setup();
    const saved = await repo.save(recipeInput(RECIPE_UUID));
    expect(saved.provenanceRunId).toBeUndefined();
  });

  it("avviser ikke-UUID provenanceRunId før DB", async () => {
    const { repo, store } = setup();
    await expect(
      repo.save(recipeInput(RECIPE_UUID, { provenanceRunId: "run-1" })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });

  it("avviser provenanceRunId som ikke finnes", async () => {
    const { repo, store } = setup({ provenanceRuns: provenanceMissing });
    await expect(
      repo.save(recipeInput(RECIPE_UUID, { provenanceRunId: RUN_UUID })),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.entries.size).toBe(0);
  });
});

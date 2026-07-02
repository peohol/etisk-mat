import { describe, expect, it } from "vitest";
import { RepositoryError, RepositoryValidationError } from "../errors";
import { SupabaseIngredientWelfareSourceRepository } from "./ingredientWelfareSourceRepository";
import type {
  IngredientWelfareSourceRow,
  IngredientWelfareSourceRowStore,
} from "./ingredientWelfareSourceRow";

interface FakeStore extends IngredientWelfareSourceRowStore {
  upsertCalls: unknown[];
  deleteCalls: string[];
  setStored(rows: IngredientWelfareSourceRow[]): void;
}

function makeStore(): FakeStore {
  const upsertCalls: unknown[] = [];
  const deleteCalls: string[] = [];
  let stored: IngredientWelfareSourceRow[] = [];
  return {
    upsertCalls,
    deleteCalls,
    setStored(rows) {
      stored = rows;
    },
    async upsertWelfareSource(welfare) {
      upsertCalls.push(welfare);
    },
    async deleteWelfareSource(ingredientId) {
      deleteCalls.push(ingredientId);
    },
    async selectAll() {
      return stored;
    },
  };
}

const repo = (store: IngredientWelfareSourceRowStore) =>
  new SupabaseIngredientWelfareSourceRepository(store);

describe("SupabaseIngredientWelfareSourceRepository", () => {
  it("validerer og lagrer en klassifisering (med provenanceRunId)", async () => {
    const store = makeStore();
    const result = await repo(store).upsert({
      ingredientId: "ing-mvt-cheddar",
      sourceAnimal: "melkeku",
      rationale: "Cheddar er en kumelkost.",
      provenanceRunId: "11111111-1111-1111-1111-111111111111",
    });
    expect(result.ingredientId).toBe("ing-mvt-cheddar");
    expect(result.sourceAnimal).toBe("melkeku");
    expect(store.upsertCalls).toHaveLength(1);
  });

  it("avviser et oppdiktet/ikke-rubrikk-dekt dyr (domeneskjema)", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({
        ingredientId: "ing-mvt-strutsefilet",
        sourceAnimal: "struts",
        rationale: "Struts har ingen velferdsrubrikk ennå.",
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("avviser en ikke-UUID provenanceRunId i produksjon (audit-integritet, Codex P2)", async () => {
    const store = makeStore();
    await expect(
      repo(store).upsert({
        ingredientId: "ing-mvt-cheddar",
        sourceAnimal: "melkeku",
        rationale: "Cheddar er en kumelkost.",
        provenanceRunId: "run-1",
      }),
    ).rejects.toBeInstanceOf(RepositoryError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("sletter en klassifisering via store", async () => {
    const store = makeStore();
    await repo(store).delete("ing-mvt-cheddar");
    expect(store.deleteCalls).toEqual(["ing-mvt-cheddar"]);
  });

  it("leser og mapper lagrede rader til IngredientWelfareSource", async () => {
    const store = makeStore();
    store.setStored([
      {
        ingredient_id: "ing-mvt-matflote",
        source_animal: "melkeku",
        rationale: "Matfløte er et kumelkprodukt.",
        provenance_run_id: null,
        created_at: "2026-06-30T00:00:00Z",
        updated_at: "2026-06-30T00:00:00Z",
      },
    ]);
    const sources = await repo(store).list();
    expect(sources).toHaveLength(1);
    expect(sources[0]?.ingredientId).toBe("ing-mvt-matflote");
    expect(sources[0]?.sourceAnimal).toBe("melkeku");
    // provenance_run_id null → utelatt i domeneobjektet.
    expect(sources[0]?.provenanceRunId).toBeUndefined();
  });
});

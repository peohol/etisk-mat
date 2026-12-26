import { describe, expect, it } from "vitest";
import { matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";
import {
  SupabaseIngredientNutritionSnapshotRepository,
  type IngredientNutritionSnapshotRow,
} from "./ingredientNutritionSnapshotRepository";
import { RepositoryValidationError } from "../errors";

const sample = matvaretabellenTestSnapshot.rows[0]!;
const sourceCodes = matvaretabellenTestSnapshot._meta.sourceCodes;

const valid = {
  ingredientId: "ing-ny",
  ingredientName: "Ny",
  sourceRecordId: "src-matvaretabellen",
  foodId: sample.raw.foodId,
  foodName: sample.raw.foodName,
  row: sample,
  sourceCodes,
  origin: "agent",
  lookupKey: `mvt:${sample.raw.foodId}`,
  rationale: "Hentet fra Matvaretabellen.",
  createdBy: "arbeid",
};

function row(
  overrides: Partial<IngredientNutritionSnapshotRow> = {},
): IngredientNutritionSnapshotRow {
  return {
    id: "3f2a9c1e-0000-4000-8000-000000000000",
    ingredient_id: valid.ingredientId,
    ingredient_name: valid.ingredientName,
    source_record_id: valid.sourceRecordId,
    food_id: valid.foodId,
    food_name: valid.foodName,
    snapshot_row: valid.row,
    source_codes: valid.sourceCodes,
    origin: valid.origin,
    lookup_key: valid.lookupKey,
    rationale: valid.rationale,
    created_by: valid.createdBy,
    created_at: "2026-12-10T05:00:00.000Z",
    retracted_at: null,
    retracted_reason: null,
    ...overrides,
  };
}

function repo(rows: IngredientNutritionSnapshotRow[] = []) {
  const inserted: unknown[] = [];
  const repository = new SupabaseIngredientNutritionSnapshotRepository({
    insertSnapshot: async (snapshot) => {
      inserted.push(snapshot);
      return "ny-id";
    },
    retractSnapshot: async () => true,
    selectCurrent: async () => rows,
    selectRetracted: async () => false,
  });
  return { repository, inserted };
}

describe("versjonerte næringsrader (ADR 0185)", () => {
  it("validerer før lagring", async () => {
    const { repository, inserted } = repo();
    expect(await repository.insert(valid)).toBe("ny-id");
    await expect(repository.insert({ ...valid, foodId: "99.999" })).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
    expect(inserted).toHaveLength(1);
  });

  it("leser gjeldende rader og hopper over rader som ikke validerer", async () => {
    const { repository } = repo([row(), row({ id: "annen", snapshot_row: { raw: {} } })]);
    const current = await repository.listCurrent();
    expect(current.map((item) => item.id)).toEqual(["3f2a9c1e-0000-4000-8000-000000000000"]);
    expect(current[0]?.row.snapshotHash).toBe(sample.snapshotHash);
    expect(current[0]?.nutritionMatch).toBe("same_food");
  });

  it("lagrer og leser stedfortreder-merkingen (#683)", async () => {
    const { repository, inserted } = repo([row({ nutrition_match: "proxy" })]);
    await repository.insert({ ...valid, nutritionMatch: "proxy" });
    expect(inserted).toEqual([expect.objectContaining({ nutritionMatch: "proxy" })]);
    expect((await repository.listCurrent())[0]?.nutritionMatch).toBe("proxy");
  });

  it("en rad som bare låner bort vekten, leses ikke som næring uten at den blir bedt om (#723)", async () => {
    const weight = { nutrition_match: "proxy", used_for: "volume_weight" };
    const { repository } = repo([row(), row({ id: "vekt", ...weight })]);
    expect((await repository.listCurrent()).map((item) => item.usedFor)).toEqual(["nutrition"]);
    expect((await repository.listCurrent(["volume_weight"])).map((item) => item.id)).toEqual([
      "vekt",
    ]);
  });
});

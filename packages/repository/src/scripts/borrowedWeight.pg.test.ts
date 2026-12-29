// Integrasjonstest for migrasjonen 20261227000000 (#723): en lånt vekt og næringen er hver sin gjeldende rad,
// og kode fra før migrasjonen lagrer fortsatt næring. Kjøres KUN når DATABASE_URL er satt.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SnapshotUse } from "@etisk-mat/matvaretabellen";
import { applyMigrations, createPgPool, type PgPool } from "../testing/postgres";

const DATABASE_URL = process.env.DATABASE_URL;

const snapshot = (foodId: string, overrides: Record<string, unknown> = {}) => ({
  ingredientId: "ing-mvt-hvitlok",
  ingredientName: "Hvitløk",
  sourceRecordId: "src-matvaretabellen",
  foodId,
  foodName: "Testvare",
  row: { raw: { foodId } },
  sourceCodes: {},
  origin: "agent",
  lookupKey: `mvt:${foodId}`,
  rationale: "Test.",
  createdBy: "arbeid",
  ...overrides,
});

describe.skipIf(!DATABASE_URL)("lånt vekt som egen rad (#723)", () => {
  let pool: PgPool;
  const insert = (value: unknown) =>
    pool.query("select insert_ingredient_nutrition_snapshot($1::jsonb)", [JSON.stringify(value)]);
  const current = async () =>
    (
      await pool.query(
        "select used_for, food_id from ingredient_nutrition_snapshots_current order by used_for",
      )
    ).rows;

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL!);
    // To ganger: hver kjøring mot DEV kjører alle migrasjonene på nytt.
    await applyMigrations(pool);
    await applyMigrations(pool);
  });
  beforeEach(() => pool.query("truncate ingredient_nutrition_snapshots"));
  afterAll(() => pool.end());

  it("en ny lånt vekt erstatter den forrige lånte, aldri næringen", async () => {
    const weight = { usedFor: "volume_weight", nutritionMatch: "proxy" };
    await insert(snapshot("06.029"));
    await insert(snapshot("06.010", weight));
    await insert(snapshot("06.042", weight));
    expect(await current()).toEqual([
      { used_for: "nutrition", food_id: "06.029" },
      { used_for: "volume_weight", food_id: "06.042" },
    ]);
  });

  it("tillater nøyaktig brukene i domeneskjemaet, én gjeldende rad for hver (#922)", async () => {
    for (const usedFor of SnapshotUse.options) {
      await insert(snapshot("05.060", { usedFor, nutritionMatch: "proxy" }));
    }
    expect((await current()).map(({ used_for }) => used_for)).toEqual(
      [...SnapshotUse.options].sort(),
    );
  });

  it("en rad fra USDA kan bare gi næring, og andre kilder avvises (#941)", async () => {
    const usda = { sourceRecordId: "src-usda-fooddata-central", lookupKey: "fdc:174527" };
    await insert(snapshot("174527", usda));
    expect(await current()).toEqual([{ used_for: "nutrition", food_id: "174527" }]);
    const weight = { usedFor: "volume_weight", nutritionMatch: "proxy" };
    await expect(insert(snapshot("174527", { ...usda, ...weight }))).rejects.toThrow(
      /source_vocab/,
    );
    await expect(insert(snapshot("1", { sourceRecordId: "src-fineli" }))).rejects.toThrow(
      /source_vocab/,
    );
  });

  it("en lånt vekt må være merket som stedfortreder", async () => {
    await expect(insert(snapshot("06.042", { usedFor: "volume_weight" }))).rejects.toThrow(
      /weight_is_stand_in/,
    );
    await expect(insert(snapshot("06.042", { usedFor: "pris" }))).rejects.toThrow(/vocab/);
  });
});

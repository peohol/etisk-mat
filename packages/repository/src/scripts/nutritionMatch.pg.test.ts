// Integrasjonstest for migrasjonen 20261226170000 (#683): treffet (samme matvare / stedfortreder) lagres
// gjennom RPC-ene, datarettingen treffer bare de to kjente fyllingene, og en redaktørs kategori røres
// ikke. Kjøres KUN når DATABASE_URL er satt (ephemeral Postgres).
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "../testing/postgres";

const DATABASE_URL = process.env.DATABASE_URL;
const MIGRATION = new URL(
  "../../../../supabase/migrations/20261226170000_nutrition_match_and_categories.sql",
  import.meta.url,
);

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  ingredientId: "ing-italiensk-krydder",
  ingredientName: "Italiensk krydder",
  sourceRecordId: "src-matvaretabellen",
  foodId: "06.163",
  foodName: "Oregano, tørket",
  row: { raw: { foodId: "06.163" } },
  sourceCodes: {},
  origin: "agent",
  lookupKey: "mvt:06.163",
  rationale: "Stedfortreder.",
  createdBy: "arbeid",
  ...overrides,
});

describe.skipIf(!DATABASE_URL)("nutrition_match og kategorier (#683)", () => {
  let pool: PgPool;
  const migrate = () => pool.query(readFileSync(MIGRATION, "utf8"));
  const insertSnapshot = (value: unknown) =>
    pool.query("select insert_ingredient_nutrition_snapshot($1::jsonb)", [JSON.stringify(value)]);
  const upsertBorrow = (value: unknown) =>
    pool.query("select upsert_ingredient_data_borrow($1::jsonb)", [JSON.stringify(value)]);
  const rows = async (sql: string) => (await pool.query(sql)).rows as Record<string, unknown>[];

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL!);
    await applyMigrations(pool);
  });
  beforeEach(() =>
    pool.query(
      "truncate ingredient_nutrition_snapshots, ingredient_data_borrows, ingredient_display_overrides",
    ),
  );
  afterAll(() => pool.end());

  it("lagrer treffet, og bruker de gamle reglene når det mangler (kode fra før)", async () => {
    await insertSnapshot(snapshot({ ingredientId: "ing-a", nutritionMatch: "proxy" }));
    await insertSnapshot(snapshot({ ingredientId: "ing-b" }));
    await upsertBorrow({
      ingredientId: "ing-c",
      nutritionFromId: "ing-mvt-x",
      nutritionMatch: "same_food",
      rationale: "r",
    });
    await upsertBorrow({ ingredientId: "ing-d", nutritionFromId: "ing-mvt-x", rationale: "r" });
    expect(
      await rows(
        `select ingredient_id, nutrition_match from ingredient_nutrition_snapshots_current
         union all select ingredient_id, nutrition_match from ingredient_data_borrows order by 1`,
      ),
    ).toEqual([
      { ingredient_id: "ing-a", nutrition_match: "proxy" },
      { ingredient_id: "ing-b", nutrition_match: "same_food" },
      { ingredient_id: "ing-c", nutrition_match: "same_food" },
      { ingredient_id: "ing-d", nutrition_match: "proxy" },
    ]);
    await expect(insertSnapshot(snapshot({ nutritionMatch: "nesten" }))).rejects.toThrow(/vocab/);
  });

  it("retter bare de to kjente fyllingene, og en ny kjøring endrer ingenting mer", async () => {
    await insertSnapshot(snapshot());
    await insertSnapshot(snapshot({ ingredientId: "ing-chiliflak" }));
    await upsertBorrow({
      ingredientId: "ing-pasta",
      nutritionFromId: "ing-mvt-lasagneplater",
      rationale: "Samme matvare.",
    });
    await upsertBorrow({
      ingredientId: "ing-kjernemelk",
      nutritionFromId: "ing-mvt-melk",
      rationale: "r",
    });
    await migrate();
    await migrate();
    expect(
      await rows(
        "select ingredient_id, nutrition_match, created_by from ingredient_nutrition_snapshots_current order by 1",
      ),
    ).toEqual([
      { ingredient_id: "ing-chiliflak", nutrition_match: "same_food", created_by: "arbeid" },
      {
        ingredient_id: "ing-italiensk-krydder",
        nutrition_match: "proxy",
        created_by: "migrasjon 20261226170000 (#683)",
      },
    ]);
    // Den gamle versjonen står i historikken.
    expect(await rows("select id from ingredient_nutrition_snapshots")).toHaveLength(3);
    expect(
      await rows("select ingredient_id, nutrition_match from ingredient_data_borrows order by 1"),
    ).toEqual([
      { ingredient_id: "ing-kjernemelk", nutrition_match: "proxy" },
      { ingredient_id: "ing-pasta", nutrition_match: "same_food" },
    ]);
  });

  it("setter kategoriene, men rører ikke en rad redaktøren har laget", async () => {
    await pool.query(
      "insert into ingredient_display_overrides (ingredient_id, category) values ('ing-mvt-honning', 'annet')",
    );
    await migrate();
    expect(
      await rows("select ingredient_id, category from ingredient_display_overrides order by 1"),
    ).toEqual([
      { ingredient_id: "ing-brunt-sukker", category: "tørrvarer_bakevarer" },
      { ingredient_id: "ing-dijonsennep", category: "sauser_smakstilsetninger" },
      { ingredient_id: "ing-lonnesirup", category: "tørrvarer_bakevarer" },
      { ingredient_id: "ing-mvt-honning", category: "annet" },
    ]);
  });
});

// Integrasjonstest for migrasjonen 20261226150000 (#645): merket hel/renset på prisversjonene.
// Kjøres KUN når DATABASE_URL er satt (ephemeral Postgres).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "../testing/postgres";

const DATABASE_URL = process.env.DATABASE_URL;

const PRICE = {
  ingredientId: "ing-test-hel",
  sourceRecordId: "src-kassalapp",
  ean: "7000000000101",
  productName: "Vare",
  store: "Meny",
  nokPerKg: 40,
  currency: "NOK",
  sourcePrice: 40,
  packageWeight: 1000,
  packageUnit: "g",
  weightSource: "field",
  basis: "weight",
  retrievedAt: "2026-12-26T06:00:00Z",
  origin: "agent",
  lookupKey: "7000000000101:hel,7000000000102:renset",
  rationale: "Vanlig hverdagsvare.",
  createdBy: "test",
};

describe.skipIf(!DATABASE_URL)("hel eller renset vare på prisen (#645)", () => {
  let pool: PgPool;
  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL!);
    await applyMigrations(pool);
    // Migreringen kjører alle filene på nytt hver gang.
    await applyMigrations(pool);
  });
  afterAll(() => pool.end());

  const store = (fields: Record<string, unknown>) =>
    pool.query("select insert_ingredient_price_snapshot($1::jsonb)", [
      JSON.stringify({ ...PRICE, ...fields }),
    ]);

  it("lagrer merkene, også når butikkprisene i spennet ikke står i rekkefølge", async () => {
    await store({
      itemForm: "whole",
      nokPerKgLow: 60,
      lowItemForm: "edible",
      nokPerKgHigh: 50,
      highItemForm: "whole",
      searchTerm: "vare",
    });
    const { rows } = await pool.query(
      `select item_form, low_item_form, high_item_form, search_term
         from ingredient_price_snapshots_current where ingredient_id = $1`,
      [PRICE.ingredientId],
    );
    expect(rows).toEqual([
      { item_form: "whole", low_item_form: "edible", high_item_form: "whole", search_term: "vare" },
    ]);
  });

  it("koden før migrasjonen kan fortsatt lagre uten merker", async () => {
    await store({});
    const { rows } = await pool.query(
      "select item_form from ingredient_price_snapshots_current where ingredient_id = $1",
      [PRICE.ingredientId],
    );
    expect(rows).toEqual([{ item_form: null }]);
  });

  it("avviser ukjente merker og et spenn med bare én ende", async () => {
    await expect(store({ itemForm: "halv" })).rejects.toMatchObject({ code: "23514" });
    await expect(store({ nokPerKgLow: 30 })).rejects.toMatchObject({ code: "23514" });
  });
});

// Integrasjonstest for migrasjonene 20261226110000 (#638) og 20261226130000 (#640): søkeord, prisdato og butikktall.
// Kjøres KUN når DATABASE_URL er satt (ephemeral Postgres).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyMigrations, countRows, createPgPool, type PgPool } from "../testing/postgres";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("søkeord for ingredienser (#638)", () => {
  let pool: PgPool;
  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL!);
    await applyMigrations(pool);
    // Migreringen kjører alle filene på nytt hver gang.
    await applyMigrations(pool);
  });
  afterAll(() => pool.end());

  it("samme ord lagres én gang per ingrediens, og forsvinner med ingrediensen", async () => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into ingredients (id, slug, canonical_name, category, created_at, updated_at)
       values (gen_random_uuid(), 'test-vineddik', 'Vineddik', 'annet', now(), now()),
              (gen_random_uuid(), 'test-eddik', 'Eddik', 'annet', now(), now()) returning id`,
    );
    const add = (ingredientId: string, term: string) =>
      pool.query(
        "insert into ingredient_search_terms (ingredient_id, term, created_by) values ($1, $2, 'test')",
        [ingredientId, term],
      );
    await add(rows[0]!.id, "rødvinseddik");
    await expect(add(rows[0]!.id, "Rødvinseddik")).rejects.toMatchObject({ code: "23505" });
    await add(rows[1]!.id, "rødvinseddik");
    await expect(add(rows[1]!.id, " ")).rejects.toMatchObject({ code: "23514" });
    await pool.query("delete from ingredients where slug like 'test-%'");
    expect(await countRows(pool, "ingredient_search_terms")).toBe(0);
  });

  it("søkeordet, prisdatoen og antall butikker følger prisversjonen og er valgfrie", async () => {
    const store = (extra: object = {}) =>
      pool.query("select insert_ingredient_price_snapshot($1::jsonb)", [
        JSON.stringify({
          ingredientId: "ing-test-pris",
          sourceRecordId: "src-kassalapp",
          ean: "7038010000737",
          productName: "Vare",
          store: "Meny",
          nokPerKg: 50,
          nokPerKgLow: 40,
          nokPerKgHigh: 60,
          bandSampleSize: 1,
          currency: "NOK",
          sourcePrice: 25,
          packageWeight: 500,
          packageUnit: "g",
          weightSource: "field",
          basis: "weight",
          url: "https://kassal.app/vare/1",
          retrievedAt: "2026-12-26T06:00:00Z",
          origin: "agent",
          lookupKey: "7038010000737",
          rationale: "Vanlig hverdagsvare.",
          createdBy: "test",
          ...extra,
        }),
      ]);
    const current = async () =>
      (
        await pool.query(
          "select search_term, source_price_date, source_store_count from ingredient_price_snapshots_current where ingredient_id = 'ing-test-pris'",
        )
      ).rows;
    await store();
    expect(await current()).toEqual([
      { search_term: null, source_price_date: null, source_store_count: null },
    ]);
    await store({
      searchTerm: "cayennepepper",
      sourcePriceDate: "2023-04-14T07:00:53.000Z",
      sourceStoreCount: 2,
    });
    expect(await current()).toEqual([
      {
        search_term: "cayennepepper",
        source_price_date: "2023-04-14T07:00:53.000Z",
        source_store_count: 2,
      },
    ]);
  });
});

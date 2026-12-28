// Integrasjonstest av måltidskalenderen mot en EPHEMERAL Postgres med det ekte skjemaet: ingen bruker når en annens
// rader, og gjentatte og samtidige trykk virker bare én gang. Kjøres KUN når DATABASE_URL er satt (CI-jobben
// `supabase-import`).
//
// Vanlig Postgres mangler `auth`-skjemaet til Supabase. Det lages her, i en transaksjon som rulles tilbake.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "@etisk-mat/repository/testing";

const DATABASE_URL = process.env.DATABASE_URL;
const MIGRATION = new URL(
  "../../../../../supabase/migrations/20261228040000_meal_calendar.sql",
  import.meta.url,
);
const ANNE = "00000000-0000-4000-8000-00000000000a";
const BO = "00000000-0000-4000-8000-00000000000b";
const DISH = "00000000-0000-4000-8000-0000000000d1";
const FINGERPRINT = "a".repeat(64);
const PRIVATE_TABLES = ["planned_dishes", "preparations"];
const SERVER_TABLES = ["feature_switches", "recipe_snapshots"];

const FAKE_AUTH = `
  drop schema if exists auth cascade;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.user', true), '')::uuid $$;
  do $$ begin
    if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;
  grant usage on schema auth, public to authenticated, anon;`;

const connect = (pool: PgPool) => pool.connect();

describe.skipIf(!DATABASE_URL)("måltidskalenderen mot ephemeral Postgres", () => {
  let pool: PgPool;
  let client: Awaited<ReturnType<typeof connect>>;

  const as = async (user: string, role = "authenticated") => {
    await client.query(`set local role ${role}`);
    await client.query("select set_config('test.user', $1, true)", [user]);
  };
  /** Feilkoden fra en setning som skal avvises, uten å ødelegge transaksjonen. */
  async function rejection(sql: string, params: unknown[] = []): Promise<string> {
    await client.query("savepoint forsok");
    const code = await client.query(sql, params).then(
      () => "gikk gjennom",
      (error: { code: string }) => error.code,
    );
    await client.query("rollback to savepoint forsok");
    return code;
  }
  const count = async (table: string) =>
    (await client.query(`select * from ${table}`)).rowCount ?? 0;

  const PLAN = `insert into planned_dishes (id, user_id, planned_on, meal, recipe_id)
                values ($1, $2, '2026-12-28', 'middag', 'rec-falafel')`;
  const COOK = `insert into preparations (user_id, planned_dish_id, cooked_on, recipe_fingerprint)
                values ($1, $2, '2026-12-28', $3)`;

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL!);
    await applyMigrations(pool);
    client = await connect(pool);
  });
  beforeEach(async () => {
    await client.query("rollback");
    await client.query("begin");
    await client.query(FAKE_AUTH);
    await client.query(readFileSync(MIGRATION, "utf8"));
    await client.query(
      `insert into recipe_snapshots (fingerprint, recipe_id, content) values ($1, 'rec-falafel', '{}')`,
      [FINGERPRINT],
    );
    await as(ANNE);
    await client.query(PLAN, [DISH, ANNE]);
    await client.query(COOK, [ANNE, DISH, FINGERPRINT]);
  });
  afterAll(async () => {
    await client.query("rollback");
    client.release();
    await pool.end();
  });

  it("viser brukeren sine egne rader", async () => {
    for (const table of PRIVATE_TABLES) expect(await count(table)).toBe(1);
  });

  it("lar ingen annen lese, slette eller skrive i en annens navn", async () => {
    await as(BO);
    for (const table of PRIVATE_TABLES) {
      expect(await count(table)).toBe(0);
      expect((await client.query(`delete from ${table}`)).rowCount).toBe(0);
    }
    expect(await rejection(PLAN, ["00000000-0000-4000-8000-0000000000d2", ANNE])).toBe("42501");
    expect(await rejection(COOK, [ANNE, DISH, FINGERPRINT])).toBe("42501");
  });

  it("lar ingen registrere en annens planlagte rett som sin egen", async () => {
    await as(ANNE);
    await client.query("delete from preparations");
    await as(BO);
    expect(await rejection(COOK, [BO, DISH, FINGERPRINT])).toBe("23503");
  });

  it("lar ingen endre en rad, heller ikke sin egen", async () => {
    for (const table of PRIVATE_TABLES) {
      expect(await rejection(`update ${table} set user_id = $1`, [BO])).toBe("42501");
    }
  });

  it("slipper ikke inn den som ikke er innlogget", async () => {
    await as("", "anon");
    for (const table of [...PRIVATE_TABLES, ...SERVER_TABLES]) {
      expect(await rejection(`select * from ${table}`)).toBe("42501");
    }
  });

  it("holder bryteren og oppskriftsversjonene unna brukerne", async () => {
    for (const table of SERVER_TABLES) {
      expect(await rejection(`select * from ${table}`)).toBe("42501");
      expect(await rejection(`delete from ${table}`)).toBe("42501");
    }
  });

  it("registrerer en rett bare én gang, og planlegger den bare én gang per dag", async () => {
    expect(await rejection(COOK, [ANNE, DISH, FINGERPRINT])).toBe("23505");
    expect(await rejection(PLAN, ["00000000-0000-4000-8000-0000000000d2", ANNE])).toBe("23505");
  });

  it("tar ikke bort en laget rett før registreringen er angret", async () => {
    expect(await rejection("delete from planned_dishes")).toBe("23503");
    await client.query("delete from preparations");
    expect((await client.query("delete from planned_dishes")).rowCount).toBe(1);
  });
});

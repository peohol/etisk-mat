// Integrasjonstest av måltidskalenderen mot en EPHEMERAL Postgres med det ekte skjemaet: ingen bruker når en annens
// rader, og gjentatte og samtidige trykk virker bare én gang. Kjøres KUN når DATABASE_URL er satt (CI-jobben
// `supabase-import`).
//
// Vanlig Postgres mangler `auth`-skjemaet til Supabase. Det lages her, i en transaksjon som rulles tilbake.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "@etisk-mat/repository/testing";

const DATABASE_URL = process.env.DATABASE_URL;
const MIGRATIONS = [
  "20261228040000_meal_calendar.sql",
  "20261228060000_meal_calendar_moves.sql",
  "20261228080000_meal_calendar_portions.sql",
  "20261228100000_meal_calendar_feedback.sql",
  "20261231050000_calendar_shopping.sql",
  "20270101180000_planned_dish_sides.sql",
  "20270101220000_shopping_purchase_at_home.sql",
].map((name) => new URL(`../../../../../supabase/migrations/${name}`, import.meta.url));
const ANNE = "00000000-0000-4000-8000-00000000000a";
const BO = "00000000-0000-4000-8000-00000000000b";
const DISH = "00000000-0000-4000-8000-0000000000d1";
const FINGERPRINT = "a".repeat(64);
const PRIVATE_TABLES = [
  "planned_dishes",
  "preparations",
  "leftover_uses",
  "dish_feedback",
  "dish_blocks",
  "meal_calendar_settings",
  "shopping_purchases",
  "shopping_items",
];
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
    for (const migration of MIGRATIONS) await client.query(readFileSync(migration, "utf8"));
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

  const NOTE = `insert into dish_feedback (user_id, preparation_id, taste) values ($1, $2, 4)`;
  const BUY = `insert into shopping_purchases (user_id, planned_dish_id, ingredient_id, grams)
               values ($1, $2, 'løk', $3)
               on conflict (user_id, planned_dish_id, ingredient_id) do nothing`;
  /** Alle de private tabellene har en rad: rester er kastet, og Anne har notert og valgt. */
  const fillTables = async () => {
    await client.query("update preparations set made_servings = 5, eaten_servings = 2");
    await client.query(
      `insert into leftover_uses (user_id, preparation_id, kind, used_on, servings)
       select $1, id, 'discarded', '2026-12-29', 2 from preparations`,
      [ANNE],
    );
    const { rows } = await client.query("select id from preparations");
    await client.query(NOTE, [ANNE, rows[0].id]);
    await client.query("insert into dish_blocks (user_id, recipe_id) values ($1, 'rec-x')", [ANNE]);
    await client.query("insert into meal_calendar_settings values ($1, true)", [ANNE]);
    await client.query(BUY, [ANNE, DISH, 200]);
    await client.query("insert into shopping_items (user_id, text) values ($1, 'Tørkerull')", [
      ANNE,
    ]);
  };

  it("viser brukeren sine egne rader", async () => {
    await fillTables();
    for (const table of PRIVATE_TABLES) expect(await count(table)).toBe(1);
  });

  it("lar brukeren slette historikken, og bare sin egen", async () => {
    await fillTables();
    await client.query(PLAN.replace("2026-12-28", "2026-12-30"), [
      "00000000-0000-4000-8000-0000000000d3",
      ANNE,
    ]);
    // Det samme som `clearHistory`: matlagingen først, så dagene som er passert.
    const clear = async () => {
      await client.query("delete from preparations");
      await client.query("delete from planned_dishes where planned_on < '2026-12-30'");
    };
    await as(BO);
    await clear();
    await as(ANNE);
    expect(await count("planned_dishes")).toBe(2);
    await clear();
    for (const table of ["preparations", "leftover_uses", "dish_feedback", "shopping_purchases"])
      expect(await count(table)).toBe(0);
    // Planen fremover og valgene står.
    expect(await count("planned_dishes")).toBe(1);
    expect(await count("dish_blocks")).toBe(1);
  });

  it("lar ingen annen lese, slette eller skrive i en annens navn", async () => {
    await fillTables();
    const { rows } = await client.query("select id from preparations");
    await as(BO);
    const use = `insert into leftover_uses (user_id, preparation_id, kind, used_on, servings)
                 values ($1, $2, 'eaten', '2026-12-29', 1)`;
    expect(await rejection(use, [BO, rows[0].id])).toBe("23503");
    expect(await rejection(use, [ANNE, rows[0].id])).toBe("42501");
    expect(await rejection(NOTE, [BO, rows[0].id])).toBe("23503");
    expect(await rejection(BUY, [BO, DISH, 200])).toBe("23503");
    expect(await rejection(BUY, [ANNE, DISH, 100])).toBe("42501");
    for (const table of PRIVATE_TABLES) {
      expect(await count(table)).toBe(0);
      expect((await client.query(`delete from ${table}`)).rowCount).toBe(0);
    }
    expect(await rejection(PLAN, ["00000000-0000-4000-8000-0000000000d2", ANNE])).toBe("42501");
    expect(await rejection(COOK, [ANNE, DISH, FINGERPRINT])).toBe("42501");
  });

  it("sletter notatet når matlagingen angres, og lagrer aldri et tomt notat", async () => {
    await fillTables();
    expect(await rejection("update dish_feedback set taste = null")).toBe("23514");
    await client.query("delete from preparations");
    expect(await count("dish_feedback")).toBe(0);
  });

  it("lar ingen registrere en annens planlagte rett som sin egen", async () => {
    await as(ANNE);
    await client.query("delete from preparations");
    await as(BO);
    expect(await rejection(COOK, [BO, DISH, FINGERPRINT])).toBe("23503");
  });

  it("lar et kryss på handlelista settes på nytt, og fjerner det sammen med retten", async () => {
    await client.query(BUY, [ANNE, DISH, 200]);
    await client.query(BUY, [ANNE, DISH, 200]);
    await client.query("update shopping_purchases set grams = 350 where grams < 350");
    const bought = "select grams, at_home from shopping_purchases";
    expect((await client.query(bought)).rows).toEqual([{ grams: "350", at_home: false }]);
    await client.query("update shopping_purchases set at_home = true");
    expect((await client.query(bought)).rows).toEqual([{ grams: "350", at_home: true }]);
    await client.query("delete from preparations");
    await client.query("delete from planned_dishes");
    expect(await count("shopping_purchases")).toBe(0);
  });

  it("beholder statistikkvalget når handledagene endres, og omvendt", async () => {
    const set = (column: string) =>
      `insert into meal_calendar_settings (user_id, ${column}) values ($1, $2)
       on conflict (user_id) do update set ${column} = excluded.${column}`;
    await client.query(set("shopping_weekdays"), [ANNE, [2, 6]]);
    await client.query(set("tracks_cooking"), [ANNE, true]);
    await client.query(set("shopping_weekdays"), [ANNE, [6]]);
    const { rows } = await client.query(
      "select tracks_cooking, shopping_weekdays from meal_calendar_settings",
    );
    expect(rows).toEqual([{ tracks_cooking: true, shopping_weekdays: [6] }]);
    expect(await rejection(set("shopping_weekdays"), [ANNE, [8]])).toBe("23514");
  });

  it("lagrer valgt tilbehør til retten er laget, og lar ingen endre en annens", async () => {
    const choose = "update planned_dishes set sides = $1 returning sides";
    expect(await rejection(choose, [["ris"]])).toBe("55000");
    await client.query("delete from preparations");
    for (const sides of [["ris", "kal"], [], null])
      expect((await client.query(choose, [sides])).rows).toEqual([{ sides }]);
    expect(await rejection(choose, [Array.from({ length: 11 }, () => "ris")])).toBe("23514");
    expect(await rejection(choose, [["ris", null]])).toBe("23514");
    await as(BO);
    expect((await client.query(choose, [["ris"]])).rows).toEqual([]);
  });

  it("lar ingen endre eieren av en rad, heller ikke sin egen", async () => {
    await fillTables();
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

  describe("flytting", () => {
    const SOUP = "00000000-0000-4000-8000-0000000000d2";
    const move = (id: string, from: string, to: string) => ({
      id,
      recipeId: id === DISH ? "rec-falafel" : "rec-suppe",
      from,
      to,
    });
    const SWAP = [move(DISH, "2026-12-28", "2026-12-30"), move(SOUP, "2026-12-30", "2026-12-28")];
    const REARRANGE = "select rearrange_planned_dishes($1::jsonb)";
    const plan = async () =>
      (
        await client.query(
          "select recipe_id || ' ' || planned_on::text as dish from planned_dishes order by planned_on, recipe_id",
        )
      ).rows.map(({ dish }) => dish);

    beforeEach(async () => {
      await client.query("delete from preparations");
      await client.query(
        `insert into planned_dishes (id, user_id, planned_on, meal, recipe_id)
         values ($1, $2, '2026-12-30', 'middag', 'rec-suppe')`,
        [SOUP, ANNE],
      );
    });

    it("lar to retter bytte dag", async () => {
      await client.query(REARRANGE, [JSON.stringify(SWAP)]);
      expect(await plan()).toEqual(["rec-suppe 2026-12-28", "rec-falafel 2026-12-30"]);
    });

    it("endrer ingen av dem når en av dem er flyttet i mellomtiden", async () => {
      const outdated = [SWAP[0], move(SOUP, "2026-12-31", "2026-12-28")];
      expect(await rejection(REARRANGE, [JSON.stringify(outdated)])).toBe("P0002");
      expect(await plan()).toEqual(["rec-falafel 2026-12-28", "rec-suppe 2026-12-30"]);
    });

    it("endrer ingen av dem når en av dem er byttet ut i mellomtiden", async () => {
      await client.query("update planned_dishes set recipe_id = 'rec-pizza' where id = $1", [SOUP]);
      expect(await rejection(REARRANGE, [JSON.stringify(SWAP)])).toBe("P0002");
      expect(await plan()).toEqual(["rec-falafel 2026-12-28", "rec-pizza 2026-12-30"]);
    });

    it("flytter, bytter ut og fjerner aldri en annens rett", async () => {
      await as(BO);
      expect(await rejection(REARRANGE, [JSON.stringify(SWAP)])).toBe("P0002");
      const changed = await client.query("update planned_dishes set locked = true");
      expect(changed.rowCount).toBe(0);
    });

    it("lar en låst rett ligge til den låses opp", async () => {
      await client.query("update planned_dishes set locked = true where id = $1", [SOUP]);
      expect(await rejection(REARRANGE, [JSON.stringify(SWAP)])).toBe("55000");
      expect(await rejection("update planned_dishes set recipe_id = 'rec-x' where locked")).toBe(
        "55000",
      );
      await client.query("update planned_dishes set locked = false");
      await client.query(REARRANGE, [JSON.stringify(SWAP)]);
    });

    it("endrer aldri en rett som er laget", async () => {
      await client.query(COOK, [ANNE, DISH, FINGERPRINT]);
      expect(await rejection(REARRANGE, [JSON.stringify(SWAP)])).toBe("55000");
      expect(await rejection("update planned_dishes set recipe_id = 'rec-x'")).toBe("55000");
    });

    it("legger ikke samme rett to ganger på en dag", async () => {
      await client.query("update planned_dishes set recipe_id = 'rec-falafel' where id = $1", [
        SOUP,
      ]);
      const onto = [{ ...move(SOUP, "2026-12-30", "2026-12-28"), recipeId: "rec-falafel" }];
      expect(await rejection(REARRANGE, [JSON.stringify(onto)])).toBe("23505");
    });

    it("er stengt for den som ikke er innlogget", async () => {
      await as("", "anon");
      expect(await rejection(REARRANGE, [JSON.stringify(SWAP)])).toBe("42501");
    });
  });

  describe("porsjoner og rester", () => {
    const SET = "select set_dish_portions($1::jsonb, $2::jsonb)";
    const SUNDAY = "2026-12-28";
    const WEDNESDAY = "2026-12-31";
    type Portions = {
      servings: number | null;
      eating: number | null;
      leftovers: { date: string; servings: number }[];
    };
    const NOTHING: Portions = { servings: null, eating: null, leftovers: [] };
    /** Eksempelet fra planen: seks porsjoner, tre samme dag og tre på onsdag. */
    const SIX: Portions = {
      servings: 6,
      eating: 3,
      leftovers: [{ date: WEDNESDAY, servings: 3 }],
    };
    const set = (seen: Portions & { cookedId?: string; date?: string }, portions: Portions) => [
      JSON.stringify({ id: DISH, recipeId: "rec-falafel", date: SUNDAY, cookedId: null, ...seen }),
      JSON.stringify(portions),
    ];
    const meals = async () =>
      (
        await client.query(
          `select planned_on::text || ' ' || coalesce(eating_servings::text, '?') as meal
             from planned_dishes order by planned_on`,
        )
      ).rows.map(({ meal }) => meal);
    const cook = async () => {
      const { rows } = await client.query(
        `insert into preparations (user_id, planned_dish_id, cooked_on, recipe_fingerprint)
         select user_id, id, planned_on, $1 from planned_dishes where id = $2 returning id`,
        [FINGERPRINT, DISH],
      );
      return rows[0].id as string;
    };
    const EAT_PLANNED = `
      insert into leftover_uses (user_id, preparation_id, planned_dish_id, kind, used_on, servings)
      select d.user_id, p.id, d.id, 'eaten', d.planned_on, d.eating_servings
        from planned_dishes d join preparations p on p.planned_dish_id = d.leftovers_of`;
    const USE = `
      insert into leftover_uses (user_id, preparation_id, kind, used_on, servings)
      values ($1, $2, 'eaten', '2026-12-29', $3)`;

    beforeEach(async () => {
      await client.query("delete from preparations");
      await client.query(SET, set(NOTHING, SIX));
    });

    it("gir to måltider av én matlaging", async () => {
      expect(await meals()).toEqual([`${SUNDAY} 3`, `${WEDNESDAY} 3`]);
      const cookedId = await cook();
      await client.query(EAT_PLANNED);
      expect(await count("preparations")).toBe(1);
      expect(await rejection(USE, [ANNE, cookedId, 1])).toBe("23514");
      // Restene er spist én gang, og er historikk til registreringen angres.
      expect(await rejection(EAT_PLANNED)).toBe("23514");
      expect(await rejection("delete from planned_dishes where leftovers_of is not null")).toBe(
        "23503",
      );
      await client.query("delete from leftover_uses");
      expect(await meals()).toEqual([`${SUNDAY} 3`, `${WEDNESDAY} 3`]);
    });

    it("registrerer planens tall, også når appen sender gamle", async () => {
      await client.query(
        `insert into preparations
           (user_id, planned_dish_id, cooked_on, recipe_fingerprint, made_servings, eaten_servings)
         values ($1, $2, '2026-12-28', $3, 4, 4)`,
        [ANNE, DISH, FINGERPRINT],
      );
      const { rows } = await client.query("select made_servings, eaten_servings from preparations");
      expect(rows).toEqual([{ made_servings: 6, eaten_servings: 3 }]);
    });

    it("går opp etter en retting, og blir aldri negativt", async () => {
      const cookedId = await cook();
      const FEWER = { servings: 6, eating: 4, leftovers: [{ date: WEDNESDAY, servings: 2 }] };
      await client.query(SET, set({ ...SIX, cookedId }, FEWER));
      expect(await meals()).toEqual([`${SUNDAY} 3`, `${WEDNESDAY} 2`]);
      await client.query(EAT_PLANNED);
      const seen = { ...FEWER, cookedId, leftovers: [] };
      expect(await rejection(SET, set(seen, { servings: 5, eating: 4, leftovers: [] }))).toBe(
        "23514",
      );
      expect(await rejection("update preparations set made_servings = 5")).toBe("23514");
      await client.query("delete from leftover_uses");
      // Også restene som bare er lagt på en dag, er opptatt.
      expect(await rejection("update preparations set made_servings = 5")).toBe("23514");
      expect(await rejection("update preparations set eaten_servings = null")).toBe("23514");
    });

    it("lar ikke rester som er lagt på en dag, bli brukt til noe annet", async () => {
      const cookedId = await cook();
      expect(await rejection(USE, [ANNE, cookedId, 1])).toBe("23514");
      await client.query("delete from planned_dishes where leftovers_of is not null");
      await client.query(USE, [ANNE, cookedId, 3]);
    });

    it("gjelder planen igjen når registreringen angres", async () => {
      await cook();
      await client.query(EAT_PLANNED);
      await client.query("delete from preparations");
      expect(await count("leftover_uses")).toBe(0);
      expect(await meals()).toEqual([`${SUNDAY} 3`, `${WEDNESDAY} 3`]);
    });

    it("tar med seg flere rester til planen når registreringen angres", async () => {
      const cookedId = await cook();
      const more = { servings: 8, eating: 2, leftovers: [{ date: WEDNESDAY, servings: 6 }] };
      await client.query(SET, set({ ...SIX, cookedId }, more));
      await client.query("delete from preparations");
      const { rows } = await client.query(
        "select servings, eating_servings from planned_dishes where leftovers_of is null",
      );
      expect(rows).toEqual([{ servings: 8, eating_servings: 2 }]);
    });

    it("endrer ingenting når noe er endret siden brukeren så det", async () => {
      for (const outdated of [
        NOTHING,
        { ...SIX, eating: 2 },
        { ...SIX, leftovers: [] },
        { ...SIX, date: "2026-12-29" },
        { ...SIX, cookedId: DISH },
      ]) {
        expect(await rejection(SET, set(outdated, { ...SIX, servings: 9 }))).toBe("P0002");
      }
      await cook();
      expect(await rejection(SET, set(SIX, { ...SIX, servings: 9 }))).toBe("P0002");
    });

    it("kan angres til det som var ukjent", async () => {
      await client.query(SET, set(SIX, NOTHING));
      expect(await meals()).toEqual([`${SUNDAY} ?`]);
    });

    it("beholder måltidet når bare antallet endres", async () => {
      const id = "select id from planned_dishes where leftovers_of is not null";
      const before = (await client.query(id)).rows;
      const two = { ...SIX, leftovers: [{ date: WEDNESDAY, servings: 2 }] };
      await client.query(SET, set(SIX, two));
      expect((await client.query(id)).rows).toEqual(before);
    });

    it("følger retten når den byttes ut eller tas bort", async () => {
      await client.query("update planned_dishes set recipe_id = 'rec-suppe' where id = $1", [DISH]);
      const { rows } = await client.query("select distinct recipe_id from planned_dishes");
      expect(rows).toEqual([{ recipe_id: "rec-suppe" }]);
      await client.query("delete from planned_dishes where id = $1", [DISH]);
      expect(await count("planned_dishes")).toBe(0);
    });

    it("lages ikke på nytt", async () => {
      expect(
        await rejection(
          `insert into preparations (user_id, planned_dish_id, cooked_on, recipe_fingerprint)
           select user_id, id, planned_on, $1 from planned_dishes where leftovers_of is not null`,
          [FINGERPRINT],
        ),
      ).toBe("23514");
    });

    it("legges ikke på en dag der noen av dem alt er spist", async () => {
      const cookedId = await cook();
      await client.query(EAT_PLANNED);
      await client.query("update preparations set made_servings = 9");
      const seen = { servings: 9, eating: 3, leftovers: [], cookedId };
      for (const servings of [2, 3]) {
        const more = { ...seen, leftovers: [{ date: WEDNESDAY, servings }] };
        expect(await rejection(SET, set(seen, more))).toBe("23505");
      }
    });

    it("er en annens rett uvedkommende", async () => {
      await as(BO);
      expect(await rejection(SET, set(SIX, NOTHING))).toBe("P0002");
      await as("", "anon");
      expect(await rejection(SET, set(SIX, NOTHING))).toBe("42501");
    });
  });
});

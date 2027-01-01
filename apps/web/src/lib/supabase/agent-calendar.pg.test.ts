// Integrasjonstest av det brukerens egen KI-agent gjør i kalenderen, mot en EPHEMERAL Postgres med det ekte skjemaet.
// Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`).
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
  "20270101180000_planned_dish_sides.sql",
  "20270101200000_user_agent_calendar.sql",
].map((name) => new URL(`../../../../../supabase/migrations/${name}`, import.meta.url));
const ANNE = "00000000-0000-4000-8000-00000000000a";
const BO = "00000000-0000-4000-8000-00000000000b";
const ANNES_AGENT = "00000000-0000-4000-8000-0000000000c1";
const ANNES_CLAUDE = "00000000-0000-4000-8000-0000000000c2";
const BOS_AGENT = "00000000-0000-4000-8000-0000000000c3";
const FISH = "00000000-0000-4000-8000-0000000000d1";
const LEFTOVERS = "00000000-0000-4000-8000-0000000000d2";
const PIZZA = "00000000-0000-4000-8000-0000000000d3";
const BOS_DISH = "00000000-0000-4000-8000-0000000000d4";
const FINGERPRINT = "a".repeat(64);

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

interface Change {
  id: string;
  version: string;
  repeated: boolean;
  before: Record<string, { recipe_id: string; planned_on: string }>;
  after: Record<string, { recipe_id: string; planned_on: string }>;
}

const connect = (pool: PgPool) => pool.connect();

describe.skipIf(!DATABASE_URL)("KI-agenten i kalenderen mot ephemeral Postgres", () => {
  let pool: PgPool;
  let client: Awaited<ReturnType<typeof connect>>;

  const asUser = async (user: string) => {
    await client.query("set local role authenticated");
    await client.query("select set_config('test.user', $1, true)", [user]);
  };
  const asServer = () => client.query("reset role");
  async function call<T>(fn: string, ...args: unknown[]): Promise<T> {
    const params = args.map((_, index) => `$${index + 1}`).join(", ");
    return (await client.query<{ result: T }>(`select ${fn}(${params}) as result`, args)).rows[0]!
      .result;
  }
  async function rejection(attempt: () => Promise<unknown>): Promise<string> {
    await client.query("savepoint forsok");
    const code = await attempt().then(
      () => "gikk gjennom",
      (error: { code: string }) => error.code,
    );
    await client.query("rollback to savepoint forsok");
    return code;
  }
  const version = (agent = ANNES_AGENT) => call<string>("user_agent_calendar_version", agent);
  const change = async (changes: object[], seen?: string, agent = ANNES_AGENT) =>
    call<Change>(
      "user_agent_change_calendar",
      agent,
      seen ?? (await version(agent)),
      JSON.stringify(changes),
    );
  const undo = (id: string, agent = ANNES_AGENT) =>
    call<string>("user_agent_undo_calendar_change", agent, id);
  /** «2027-01-04 fisk», og «L» foran det som er låst. */
  const calendar = async (user = ANNE) =>
    (
      await client.query<{ row: string }>(
        `select concat(case when locked then 'L ' end, planned_on, ' ', recipe_id,
                  case when leftovers_of is not null then ' rester' end, ' ' || array_to_string(sides, '+')) as row
         from planned_dishes where user_id = $1 order by planned_on, recipe_id`,
        [user],
      )
    ).rows.map(({ row }) => row);
  const START = [
    "2027-01-04 fisk ris+gulrot",
    "2027-01-06 fisk rester",
    "L 2027-01-08 pizza",
  ] as const;
  const SOUP = { do: "add", date: "2027-01-05", meal: "middag", recipeId: "suppe" };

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
    await client.query("update user_agent_access set enabled = true");
    await client.query("update feature_switches set enabled = true");
    await client.query(
      `insert into user_agent_connections (id, user_id, client_id, client_name, scope, calendar_access) values
         ($1, $4, 'c', 'ChatGPT', 'meny.les', true), ($2, $4, 'c', 'Claude', 'meny.les', true),
         ($3, $5, 'c', 'ChatGPT', 'meny.les', true)`,
      [ANNES_AGENT, ANNES_CLAUDE, BOS_AGENT, ANNE, BO],
    );
    await client.query(
      `insert into planned_dishes
         (id, user_id, planned_on, meal, recipe_id, servings, eating_servings, leftovers_of, sides, locked) values
         ($1, $5, '2027-01-04', 'middag', 'fisk', 4, 2, null, '{ris,gulrot}', false),
         ($2, $5, '2027-01-06', 'middag', 'fisk', null, 2, $1, null, false),
         ($3, $5, '2027-01-08', 'middag', 'pizza', null, null, null, null, true),
         ($4, $6, '2027-01-04', 'middag', 'taco', null, null, null, null, false)`,
      [FISH, LEFTOVERS, PIZZA, BOS_DISH, ANNE, BO],
    );
  });
  afterAll(async () => {
    await client.query("rollback");
    client.release();
    await pool.end();
  });

  it("legger inn, bytter, flytter, låser og tar bort samlet, og alt kan angres", async () => {
    const before = await version();
    const done = await change([
      SOUP,
      { do: "replace", dishId: FISH, recipeId: "gryte" },
      { do: "lock", dishId: PIZZA, locked: false },
      { do: "move", dishId: PIZZA, date: "2027-01-09" },
    ]);
    // Restene følger retten, og tilbehøret til fisken blir ikke med over på gryta.
    const after = [
      "2027-01-04 gryte",
      "2027-01-05 suppe",
      "2027-01-06 gryte rester",
      "2027-01-09 pizza",
    ];
    expect(await calendar()).toEqual(after);
    expect(Object.keys(done.before).sort()).toEqual([FISH, LEFTOVERS, PIZZA]);
    expect(Object.keys(done.after)).toHaveLength(4);
    expect(done.version).toBe(await version());

    expect(await undo(done.id)).toBe(before);
    expect(await calendar()).toEqual(START);
    // En gang til gjør ingenting.
    expect(await undo(done.id)).toBe(before);
  });

  it("legger tilbake en rett som ble tatt bort, sammen med restene", async () => {
    const { id } = await change([{ do: "remove", dishId: FISH }]);
    expect(await calendar()).toEqual(["L 2027-01-08 pizza"]);
    await undo(id);
    expect(await calendar()).toEqual(START);
  });

  it("legger tilbake alle kolonnene. En ny kolonne må inn i `revert_calendar_change` før den står her", async () => {
    const { rows } = await client.query<{ name: string }>(
      `select column_name as name from information_schema.columns
       where table_schema = 'public' and table_name = 'planned_dishes' order by column_name`,
    );
    expect(rows.map(({ name }) => name)).toEqual([
      "created_at",
      "eating_servings",
      "id",
      "leftovers_of",
      "locked",
      "meal",
      "planned_on",
      "recipe_id",
      "servings",
      "sides",
      "user_id",
    ]);
  });

  it("låser opp igjen når det angres, også når retten ble flyttet først", async () => {
    const { id } = await change([
      { do: "move", dishId: FISH, date: "2027-01-05" },
      { do: "lock", dishId: FISH, locked: true },
    ]);
    await undo(id);
    expect(await calendar()).toEqual(START);
  });

  it("gjør alt eller ingenting, og rører ikke det som er låst eller laget", async () => {
    await client.query(
      "insert into recipe_snapshots (fingerprint, recipe_id, content) values ($1, 'fisk', '{}')",
      [FINGERPRINT],
    );
    for (const locked of [
      { do: "remove", dishId: PIZZA },
      { do: "move", dishId: PIZZA, date: "2027-01-09" },
    ])
      expect(await rejection(() => change([SOUP, locked]))).toBe("55000");
    await client.query(
      "insert into preparations (user_id, planned_dish_id, cooked_on, recipe_fingerprint) values ($1, $2, '2027-01-04', $3)",
      [ANNE, FISH, FINGERPRINT],
    );
    expect(await rejection(() => change([SOUP, { do: "remove", dishId: FISH }]))).toBe("23503");
    expect(
      await rejection(() => change([SOUP, { do: "replace", dishId: FISH, recipeId: "x" }])),
    ).toBe("55000");
    expect(await rejection(() => change([SOUP, SOUP]))).toBe("23505");
    expect(await calendar()).toEqual(START);
  });

  it("når aldri en annen brukers kalender eller endringer", async () => {
    expect(await rejection(() => change([{ do: "remove", dishId: BOS_DISH }]))).toBe("P0002");
    const { id } = await change([SOUP]);
    expect(await rejection(() => undo(id, BOS_AGENT))).toBe("42704");
    // Heller ikke en annen agent hos samme bruker.
    expect(await rejection(() => undo(id, ANNES_CLAUDE))).toBe("42704");
    expect(await calendar(BO)).toEqual(["2027-01-04 taco"]);

    await asUser(BO);
    expect((await client.query("select * from agent_calendar_changes")).rowCount).toBe(0);
    expect(await rejection(() => call("undo_agent_calendar_change", id))).toBe("42704");
    expect(await rejection(() => call("revert_calendar_change", ANNE, id, null))).toBe("42704");
    expect(await call("planned_dishes_state", ANNE)).toEqual({});
    for (const fn of ["user_agent_calendar_connection", "user_agent_calendar_version"])
      expect(await rejection(() => call(fn, ANNES_AGENT))).toBe("42501");
    expect(await rejection(() => call("user_agent_undo_calendar_change", ANNES_AGENT, id))).toBe(
      "42501",
    );
    expect(await rejection(() => call("user_agent_change_calendar", ANNES_AGENT, "x", "[]"))).toBe(
      "42501",
    );
    expect(
      await rejection(() =>
        client.query("update agent_calendar_changes set user_id = $1, after = '{}'", [BO]),
      ),
    ).toBe("42501");
  });

  it("brukeren kan angre selv, også når agenten er koblet fra", async () => {
    const { id } = await change([SOUP, { do: "remove", dishId: FISH }]);
    await client.query("update user_agent_connections set revoked_at = now()");
    await asUser(ANNE);
    await call("undo_agent_calendar_change", id);
    await asServer();
    expect(await calendar()).toEqual(START);
  });

  it("angrer ikke når brukeren har endret noe av det siden, men lar resten være i fred", async () => {
    const { id, after } = await change([SOUP]);
    const [soupId] = Object.keys(after);
    await client.query("update planned_dishes set locked = false where id = $1", [PIZZA]);
    await client.query("savepoint endret");
    await client.query("update planned_dishes set planned_on = '2027-01-07' where id = $1", [
      soupId,
    ]);
    expect(await rejection(() => undo(id))).toBe("P0002");
    await client.query("rollback to savepoint endret");
    await undo(id);
    expect(await calendar()).toEqual([...START.slice(0, 2), "2027-01-08 pizza"]);
  });

  it("angrer ikke når brukeren har lagt inn rester av retten siden", async () => {
    const { id } = await change([{ do: "replace", dishId: FISH, recipeId: "suppe" }]);
    await client.query(
      `insert into planned_dishes (user_id, planned_on, meal, recipe_id, eating_servings, leftovers_of, created_at)
       values ($1, '2027-01-07', 'middag', 'suppe', 1, $2, now() + interval '1 minute')`,
      [ANNE, FISH],
    );
    const now = await calendar();
    expect(await rejection(() => undo(id))).toBe("P0002");
    expect(await calendar()).toEqual(now);
  });

  it("gjør samme bestilling bare én gang, og avviser en gammel kalender", async () => {
    const seen = await version();
    const first = await change([SOUP], seen);
    const again = await change([SOUP], seen);
    expect(again).toMatchObject({ id: first.id, repeated: true, version: first.version });
    expect(await calendar()).toHaveLength(4);
    expect(await rejection(() => change([{ do: "remove", dishId: FISH }], seen))).toBe("P0002");
    // Angret, og bestilt på nytt: da skal det gjøres igjen.
    await undo(first.id);
    expect(await change([SOUP], seen)).toMatchObject({ repeated: false });
  });

  it("krever brukerens ja, og stopper når det trekkes tilbake eller en bryter slås av", async () => {
    const seen = await version();
    for (const [sql, code] of [
      ["update user_agent_connections set calendar_access = false", "42501"],
      ["update user_agent_connections set revoked_at = now()", "42501"],
      ["update feature_switches set enabled = false where name = 'agent_calendar'", "0A000"],
      ["update feature_switches set enabled = false where name = 'meal_calendar'", "0A000"],
      ["update user_agent_access set enabled = false", "0A000"],
    ] as const) {
      await client.query("savepoint av");
      await client.query(sql);
      expect(await rejection(() => version()), sql).toBe(code);
      expect(await rejection(() => change([SOUP], seen)), sql).toBe(code);
      await client.query("rollback to savepoint av");
    }
  });

  it("stopper en løpsk agent etter femti endringer på et døgn, og glemmer det som er over en måned gammelt", async () => {
    await client.query(
      `insert into agent_calendar_changes (user_id, agent_name, base_version, request, before, after, created_at)
       select $1, 'ChatGPT', 'x', '[]', '{}', '{}', now() - interval '31 days' from generate_series(1, 60)`,
      [ANNE],
    );
    const { id } = await change([SOUP]);
    expect((await client.query("select id from agent_calendar_changes")).rows).toEqual([{ id }]);
    await client.query(
      `insert into agent_calendar_changes (user_id, agent_name, base_version, request, before, after)
       select $1, 'ChatGPT', 'x', '[]', '{}', '{}' from generate_series(1, 49)`,
      [ANNE],
    );
    expect(await rejection(() => change([{ do: "remove", dishId: FISH }]))).toBe("54000");
  });
});

// Integrasjonstest av tilkoblingene til brukernes egne KI-agenter (#838) mot en EPHEMERAL Postgres med det ekte
// skjemaet. Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "@etisk-mat/repository/testing";
import { hashSecret } from "@/lib/oauth/server";

const DATABASE_URL = process.env.DATABASE_URL;
const TABLES = "user_agent_tokens, user_agent_connections";
const CLIENT = "https://chatgpt.com/oauth/abc/client.json";
const REDIRECT = "https://chatgpt.com/connector/oauth/abc";
const ANNE = "00000000-0000-4000-8000-00000000000a";
const BO = "00000000-0000-4000-8000-00000000000b";

describe.skipIf(!DATABASE_URL)("brukernes KI-agenter mot ephemeral Postgres", () => {
  let pool: PgPool;

  async function call<T>(fn: string, ...args: unknown[]): Promise<T> {
    const params = args.map((_, index) => `$${index + 1}`).join(", ");
    const { rows } = await pool.query<{ result: T }>(`select ${fn}(${params}) as result`, args);
    return rows[0]!.result;
  }
  const addCode = (
    code: string,
    userId: string,
    { client = "ChatGPT", expires = "5 minutes" } = {},
  ) =>
    pool.query(
      `insert into user_agent_tokens
         (token_hash, kind, user_id, client_id, client_name, scope, redirect_uri, code_challenge, expires_at)
       values ($1, 'code', $2, $3, $4, 'meny.les', $5, 'utfordring', now() + $6::interval)`,
      [hashSecret(code), userId, CLIENT, client, REDIRECT, expires],
    );
  const exchange = (
    code: string,
    access: string,
    { client = CLIENT, redirect = REDIRECT, challenge = "utfordring" } = {},
  ) =>
    call<boolean>(
      "user_agent_exchange",
      hashSecret(code),
      client,
      redirect,
      challenge,
      hashSecret(access),
      hashSecret(`${access}-fornyelse`),
    );
  const refresh = (token: string, access: string) =>
    call<boolean>(
      "user_agent_refresh",
      hashSecret(token),
      CLIENT,
      hashSecret(access),
      hashSecret(`${access}-fornyelse`),
    );
  const owner = async (access: string) =>
    (
      await pool.query<{ user_id: string; scope: string; limited: boolean }>(
        "select user_id, scope, limited from user_agent_authenticate($1)",
        [hashSecret(access)],
      )
    ).rows[0];
  async function connect(userId: string, access: string, client?: string) {
    await addCode(`kode-${access}`, userId, { client });
    expect(await exchange(`kode-${access}`, access)).toBe(true);
  }
  const switchAccess = (enabled: boolean) =>
    pool.query("update user_agent_access set enabled = $1", [enabled]);

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL as string);
    await applyMigrations(pool);
  }, 60_000);
  afterAll(async () => {
    await pool.query(`truncate table ${TABLES} cascade`);
    await pool.end();
  });
  beforeEach(async () => {
    await pool.query(`truncate table ${TABLES} cascade`);
    await switchAccess(true);
  });

  it("hvert token gir bare sin egen bruker", async () => {
    await connect(ANNE, "anne");
    await connect(BO, "bo");
    expect(await owner("anne")).toEqual({ user_id: ANNE, scope: "meny.les", limited: false });
    expect(await owner("bo")).toMatchObject({ user_id: BO });
    // Fornyelsestokenet, koden og ukjente tokener er ikke tilgangstokener.
    for (const other of ["anne-fornyelse", "kode-anne", "ukjent"]) {
      expect(await owner(other)).toBeUndefined();
    }
  });

  it("en fornyelse beholder brukeren", async () => {
    await connect(ANNE, "anne");
    await connect(BO, "bo");
    expect(await refresh("anne-fornyelse", "anne2")).toBe(true);
    expect(await owner("anne2")).toMatchObject({ user_id: ANNE });
  });

  it("en kode med feil klient, tilbakeadresse eller utfordring, eller som er utløpt, gir ingenting", async () => {
    await addCode("kode", ANNE);
    await addCode("gammel", ANNE, { expires: "-1 second" });
    expect(await exchange("kode", "x", { client: "https://chatgpt.com/annen" })).toBe(false);
    expect(await exchange("kode", "x", { redirect: `${REDIRECT}x` })).toBe(false);
    expect(await exchange("kode", "x", { challenge: "feil" })).toBe(false);
    expect(await exchange("gammel", "x")).toBe(false);
    expect(await owner("x")).toBeUndefined();
  });

  it("en kode brukt to ganger trekker tilkoblingen tilbake", async () => {
    await connect(ANNE, "t1");
    expect(await exchange("kode-t1", "t2")).toBe(false);
    expect(await owner("t1")).toBeUndefined();
  });

  it("en ny tilkobling erstatter bare den samme tjenesten hos samme bruker", async () => {
    await connect(ANNE, "gammel");
    await connect(ANNE, "claude", "Claude");
    await connect(BO, "bo");
    await connect(ANNE, "ny");
    expect(await owner("gammel")).toBeUndefined();
    for (const still of ["ny", "claude", "bo"]) expect(await owner(still)).toBeDefined();
  });

  it("fornyelse bytter token; gjenbruk senere trekker tilkoblingen tilbake", async () => {
    await connect(ANNE, "t1");
    expect(await refresh("t1-fornyelse", "t2")).toBe(true);
    // Mistet svar: samme token på nytt innen ett minutt.
    expect(await refresh("t1-fornyelse", "t3")).toBe(true);
    await pool.query(
      "update user_agent_tokens set used_at = now() - interval '2 minutes' where token_hash = $1",
      [hashSecret("t1-fornyelse")],
    );
    expect(await refresh("t1-fornyelse", "t4")).toBe(false);
    expect(await owner("t2")).toBeUndefined();
    expect(await refresh("t2-fornyelse", "t5")).toBe(false);
  });

  it("et utløpt token eller en frakoblet agent slipper ikke inn", async () => {
    await connect(ANNE, "t1");
    await pool.query("update user_agent_tokens set expires_at = now() where kind = 'access'");
    expect(await owner("t1")).toBeUndefined();
    await refresh("t1-fornyelse", "t2");
    expect(await owner("t2")).toBeDefined();
    await pool.query("update user_agent_connections set revoked_at = now()");
    expect(await owner("t2")).toBeUndefined();
    expect(await refresh("t2-fornyelse", "t3")).toBe(false);
  });

  it("bryteren stopper kall, fornyelser og nye tilkoblinger, og tilkoblingen virker igjen etterpå", async () => {
    await connect(ANNE, "t1");
    await addCode("venter", ANNE, { client: "Claude" });
    await switchAccess(false);
    // Feil, ikke avslag: et avslag ville fått KI-tjenesten til å glemme tilkoblingen.
    for (const attempt of [
      () => owner("t1"),
      () => refresh("t1-fornyelse", "t2"),
      () => exchange("venter", "t3"),
    ]) {
      await expect(attempt()).rejects.toThrow("slått av");
    }
    await switchAccess(true);
    expect(await owner("t1")).toBeDefined();
    expect(await refresh("t1-fornyelse", "t2")).toBe(true);
  });

  it("begrenser antall kall i minuttet, for én tilkobling om gangen", async () => {
    await connect(ANNE, "anne");
    await connect(BO, "bo");
    await pool.query(
      "update user_agent_connections set last_used_at = now(), minute_calls = 60 where user_id = $1",
      [ANNE],
    );
    // Blir minuttet nytt mellom de to kallene, begynner tellingen på nytt, så tiden låses i en transaksjon.
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(
        "update user_agent_connections set last_used_at = now() where user_id = $1",
        [ANNE],
      );
      const { rows } = await client.query("select limited from user_agent_authenticate($1)", [
        hashSecret("anne"),
      ]);
      expect(rows).toEqual([{ limited: true }]);
      await client.query("commit");
    } finally {
      client.release();
    }
    expect(await owner("bo")).toMatchObject({ limited: false });
    await pool.query(
      "update user_agent_connections set last_used_at = now() - interval '1 minute'",
    );
    expect(await owner("anne")).toMatchObject({ limited: false });
  });

  it("tokener for bildene og redaksjonen er ukjente her, og omvendt", async () => {
    await connect(ANNE, "bruker");
    await pool.query(
      "insert into agent_keys (label, role, key_hash) values ('test', 'bilder', $1) on conflict do nothing",
      [hashSecret("redaksjon")],
    );
    expect(await owner("redaksjon")).toBeUndefined();
    const asEditor = await pool.query("select * from agent_key_for_access_token($1)", [
      hashSecret("bruker"),
    ]);
    const asKey = await pool.query("select 1 from agent_keys where key_hash = $1", [
      hashSecret("bruker"),
    ]);
    expect([...asEditor.rows, ...asKey.rows]).toEqual([]);
    await pool.query("delete from agent_keys where key_hash = $1", [hashSecret("redaksjon")]);
  });

  it("innloggede brukere når verken tabellene eller funksjonene direkte", async () => {
    const { rows } = await pool.query<{ name: string; allowed: boolean }>(
      `select r.rolname || ' ' || t as name, has_table_privilege(r.rolname, t, 'select') as allowed
         from pg_roles r, unnest(array['user_agent_access', 'user_agent_connections', 'user_agent_tokens']) t
         where r.rolname in ('anon', 'authenticated')
       union all
       select r.rolname || ' ' || p.proname, has_function_privilege(r.rolname, p.oid, 'execute')
         from pg_roles r, pg_proc p
         where r.rolname in ('anon', 'authenticated') and p.proname like 'user\\_agent\\_%'`,
    );
    expect(rows.filter(({ allowed }) => allowed)).toEqual([]);
    const policies = await pool.query(
      "select relname, relrowsecurity from pg_class where relname like 'user\\_agent\\_%' and relkind = 'r'",
    );
    expect(policies.rows).toHaveLength(3);
    expect(policies.rows.every((row) => row.relrowsecurity)).toBe(true);
  });
});

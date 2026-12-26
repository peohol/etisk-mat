// Integrasjonstest av bildeforslagene og innloggingen for ChatGPT (#812) mot en EPHEMERAL Postgres med det
// ekte skjemaet. Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "@etisk-mat/repository/testing";
import { hashAgentKey } from "./auth";

const DATABASE_URL = process.env.DATABASE_URL;
const TABLES =
  "agent_oauth_tokens, entity_image_candidates, entity_images, agent_task_events, agent_keys";
const CLIENT = "https://chatgpt.com/oauth/abc/client.json";
const REDIRECT = "https://chatgpt.com/connector/oauth/abc";

describe.skipIf(!DATABASE_URL)("bildeforslag og innlogging mot ephemeral Postgres", () => {
  let pool: PgPool;
  let keyId: string;

  async function call<T>(fn: string, ...args: unknown[]): Promise<T> {
    const params = args.map((_, index) => `$${index + 1}`).join(", ");
    const { rows } = await pool.query<{ result: T }>(`select ${fn}(${params}) as result`, args);
    return rows[0]!.result;
  }
  const submit = (entityId: string, sha: string, path = `ingredient/${entityId}/${sha}.webp`) =>
    call<{ ok: boolean; id: string; created?: boolean; code?: string }>(
      "submit_image_candidate",
      JSON.stringify({
        entityType: "ingredient",
        entityId,
        storagePath: path,
        altText: "En grønnsak.",
        width: 1536,
        height: 1024,
        sourceSha256: sha.repeat(64).slice(0, 64),
        promptVersion: "v1",
      }),
      keyId,
    );
  const approve = (id: string, path: string, expected: string | null) =>
    call<Record<string, unknown>>(
      "approve_image_candidate",
      id,
      path,
      "Ny tekst.",
      expected,
      "test",
    );
  const status = async (id: string) =>
    (
      await pool.query("select status, decision_note from entity_image_candidates where id = $1", [
        id,
      ])
    ).rows[0];
  const activeConnections = async () =>
    (
      await pool.query(
        "select id from agent_keys where oauth_client_id is not null and revoked_at is null",
      )
    ).rows.length;

  /** Venter til et annet kall faktisk står og venter på en lås, så testen treffer samtidigheten. */
  async function waitForLock() {
    for (let attempt = 0; attempt < 200; attempt++) {
      const { rows } = await pool.query(
        "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
      );
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("Ingen ventet på en lås");
  }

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
    const { rows } = await pool.query<{ id: string }>(
      "insert into agent_keys (label, role, key_hash) values ('bilder', 'bilder', $1) returning id",
      [hashAgentKey("bilder-nokkel-for-test")],
    );
    keyId = rows[0]!.id;
  });

  it("et nytt forsøk med samme fil gir samme forslag, ikke en dublett", async () => {
    const first = await submit("ing-a", "a");
    const again = await submit("ing-a", "a", "ingredient/ing-a/annen.webp");
    expect([first.created, again.created]).toEqual([true, false]);
    expect(again.id).toBe(first.id);
  });

  it("stopper ved fem forslag til samme motiv, men ikke for andre motiver", async () => {
    for (const sha of ["1", "2", "3", "4", "5"]) expect((await submit("ing-a", sha)).ok).toBe(true);
    expect(await submit("ing-a", "6")).toEqual({ ok: false, code: "too_many_pending" });
    expect((await submit("ing-b", "6")).ok).toBe(true);
  });

  it("godkjenning tar bildet i bruk med spor, og avslår de andre forslagene uten merknad", async () => {
    const [chosen, other, unrelated] = [
      await submit("ing-a", "a"),
      await submit("ing-a", "b"),
      await submit("ing-b", "c"),
    ];
    const outcome = await approve(chosen.id, "ingredient/ing-a/ny.webp", null);
    expect(outcome).toMatchObject({ ok: true, replacedPath: null });
    expect((outcome.candidatePaths as string[]).sort()).toEqual([
      "ingredient/ing-a/a.webp",
      "ingredient/ing-a/b.webp",
    ]);
    const { rows } = await pool.query("select * from entity_images");
    expect(rows).toMatchObject([
      {
        entity_id: "ing-a",
        storage_path: "ingredient/ing-a/ny.webp",
        alt_text: "Ny tekst.",
        source_kind: "ai_generated",
        provenance_run_id: chosen.id,
      },
    ]);
    expect(await status(chosen.id)).toMatchObject({ status: "approved" });
    expect(await status(other.id)).toEqual({ status: "rejected", decision_note: null });
    expect(await status(unrelated.id)).toMatchObject({ status: "pending" });
    expect(await approve(chosen.id, "x.webp", null)).toEqual({ ok: false, code: "not_pending" });
  });

  it("overskriver ikke et bilde redaktøren ikke har sett", async () => {
    const first = await submit("ing-a", "a");
    const second = await submit("ing-a", "b");
    await approve(first.id, "ingredient/ing-a/en.webp", null);
    // Et nytt forslag etterpå, mens siden fortsatt tror at motivet mangler bilde.
    const third = await submit("ing-a", "c");
    expect(await status(second.id)).toMatchObject({ status: "rejected" });
    expect(await approve(third.id, "ingredient/ing-a/to.webp", null)).toEqual({
      ok: false,
      code: "image_changed",
    });
    expect(await status(third.id)).toMatchObject({ status: "pending" });
    expect(
      await approve(third.id, "ingredient/ing-a/to.webp", "ingredient/ing-a/en.webp"),
    ).toMatchObject({ ok: true, replacedPath: "ingredient/ing-a/en.webp" });
  });

  it("overskriver ikke et bilde som lagres samtidig for et motiv uten bilde", async () => {
    const { id } = await submit("ing-a", "a");
    const editor = await pool.connect();
    try {
      await editor.query("begin");
      await editor.query("select upsert_entity_image($1)", [
        JSON.stringify({
          entityType: "ingredient",
          entityId: "ing-a",
          storagePath: "ingredient/ing-a/manuelt.jpg",
          width: 1536,
          height: 1024,
          sourceKind: "manual_upload",
        }),
      ]);
      const approval = approve(id, "ingredient/ing-a/ny.webp", null);
      await waitForLock();
      await editor.query("commit");
      expect(await approval).toEqual({ ok: false, code: "image_changed" });
    } finally {
      editor.release();
    }
    const { rows } = await pool.query("select storage_path from entity_images");
    expect(rows).toEqual([{ storage_path: "ingredient/ing-a/manuelt.jpg" }]);
    expect(await status(id)).toMatchObject({ status: "pending" });
  });

  it("et forkastet bilde får merknaden og kan sendes inn på nytt", async () => {
    const first = await submit("ing-a", "a");
    expect(await call("reject_image_candidate", first.id, "for mørkt", "test")).toEqual({
      ok: true,
      candidatePath: "ingredient/ing-a/a.webp",
    });
    expect(await status(first.id)).toEqual({ status: "rejected", decision_note: "for mørkt" });
    expect(await call("reject_image_candidate", first.id, null, "test")).toMatchObject({
      ok: false,
    });
    expect((await submit("ing-a", "a", "ingredient/ing-a/igjen.webp")).created).toBe(true);
  });

  async function addCode(name: string, expires = "5 minutes") {
    await pool.query(
      `insert into agent_oauth_tokens (token_hash, kind, client_id, redirect_uri, code_challenge, expires_at)
       values ($1, 'code', $2, $3, 'utfordring', now() + $4::interval)`,
      [hashAgentKey(name), CLIENT, REDIRECT, expires],
    );
  }
  const exchange = (
    code: string,
    access: string,
    { client = CLIENT, redirect = REDIRECT, challenge = "utfordring" } = {},
  ) =>
    call<boolean>(
      "agent_oauth_exchange",
      hashAgentKey(code),
      client,
      redirect,
      challenge,
      "ChatGPT",
      hashAgentKey(access),
      hashAgentKey(`${access}-fornyelse`),
    );
  const refresh = (token: string, access: string) =>
    call<boolean>(
      "agent_oauth_refresh",
      hashAgentKey(token),
      CLIENT,
      hashAgentKey(access),
      hashAgentKey(`${access}-fornyelse`),
    );
  const owner = async (access: string) =>
    (await pool.query("select * from agent_key_for_access_token($1)", [hashAgentKey(access)]))
      .rows[0];

  it("en kode gir en tilkobling som bare har bilderollen", async () => {
    await addCode("kode");
    expect(await exchange("kode", "t1")).toBe(true);
    expect(await owner("t1")).toMatchObject({ role: "bilder", label: "ChatGPT" });
    // Fornyelsestokenet og koden er ikke tilgangstokener.
    expect(await owner("t1-fornyelse")).toBeUndefined();
    expect(await owner("kode")).toBeUndefined();
  });

  it("en kode med feil klient, tilbakeadresse eller utfordring, eller som er utløpt, gir ingenting", async () => {
    await addCode("kode");
    await addCode("gammel", "-1 second");
    expect(await exchange("kode", "x", { client: "https://chatgpt.com/annen" })).toBe(false);
    expect(await exchange("kode", "x", { redirect: `${REDIRECT}x` })).toBe(false);
    expect(await exchange("kode", "x", { challenge: "feil" })).toBe(false);
    expect(await exchange("gammel", "x")).toBe(false);
    expect(await exchange("ukjent", "x")).toBe(false);
    expect(await activeConnections()).toBe(0);
  });

  it("en kode brukt to ganger trekker tilkoblingen tilbake", async () => {
    await addCode("kode");
    await exchange("kode", "t1");
    expect(await exchange("kode", "t2")).toBe(false);
    expect(await owner("t1")).toBeUndefined();
    expect(await activeConnections()).toBe(0);
  });

  it("en ny tilkobling erstatter den forrige, men rører ikke de andre nøklene", async () => {
    await addCode("kode1");
    await addCode("kode2");
    await exchange("kode1", "t1");
    await exchange("kode2", "t2");
    expect(await owner("t1")).toBeUndefined();
    expect(await owner("t2")).toBeDefined();
    const { rows } = await pool.query("select revoked_at from agent_keys where id = $1", [keyId]);
    expect(rows[0].revoked_at).toBeNull();
  });

  it("to koder vekslet inn samtidig gir én aktiv tilkobling", async () => {
    await addCode("kode1");
    await addCode("kode2");
    const first = await pool.connect();
    try {
      await first.query("begin");
      await first.query(
        "select agent_oauth_exchange($1, $2, $3, 'utfordring', 'ChatGPT', $4, $5)",
        [hashAgentKey("kode1"), CLIENT, REDIRECT, hashAgentKey("t1"), hashAgentKey("t1-fornyelse")],
      );
      const second = exchange("kode2", "t2");
      await waitForLock();
      await first.query("commit");
      expect(await second).toBe(true);
    } finally {
      first.release();
    }
    expect(await activeConnections()).toBe(1);
    expect(await owner("t2")).toBeDefined();
  });

  it("fornyelse bytter token; gjenbruk senere trekker tilkoblingen tilbake", async () => {
    await addCode("kode");
    await exchange("kode", "t1");
    expect(await refresh("t1-fornyelse", "t2")).toBe(true);
    expect(await owner("t2")).toBeDefined();
    // Mistet svar: samme token på nytt innen ett minutt.
    expect(await refresh("t1-fornyelse", "t3")).toBe(true);
    await pool.query(
      "update agent_oauth_tokens set used_at = now() - interval '2 minutes' where token_hash = $1",
      [hashAgentKey("t1-fornyelse")],
    );
    expect(await refresh("t1-fornyelse", "t4")).toBe(false);
    expect(await owner("t2")).toBeUndefined();
    expect(await refresh("t2-fornyelse", "t5")).toBe(false);
  });

  it("et utløpt tilgangstoken eller en frakoblet tilkobling slipper ikke inn", async () => {
    await addCode("kode");
    await exchange("kode", "t1");
    await pool.query("update agent_oauth_tokens set expires_at = now() where kind = 'access'");
    expect(await owner("t1")).toBeUndefined();
    await refresh("t1-fornyelse", "t2");
    expect(await owner("t2")).toBeDefined();
    await pool.query("update agent_keys set revoked_at = now() where oauth_client_id is not null");
    expect(await owner("t2")).toBeUndefined();
    expect(await refresh("t2-fornyelse", "t3")).toBe(false);
  });
});

// Tabellen og funksjonen for opplysninger om retter mot en EPHEMERAL Postgres med det ekte skjemaet. Kjøres bare når
// DATABASE_URL er satt (CI-jobben `supabase-import`).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "@etisk-mat/repository/testing";
import { hashAgentKey } from "./auth";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("recipe_menu_facts mot ephemeral Postgres", () => {
  let pool: PgPool;
  let worker: string;
  let controller: string;

  const clear = () =>
    pool.query(
      "truncate table recipe_menu_facts, agent_task_events, agent_tasks, agent_keys cascade",
    );
  const addKey = async (label: string, role: string) => {
    const { rows } = await pool.query<{ id: string }>(
      "insert into agent_keys (label, role, key_hash) values ($1, $2, $3) returning id",
      [label, role, hashAgentKey(`${label}-nokkel-for-test`)],
    );
    return rows[0]!.id;
  };
  const propose = async (key = worker) => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into recipe_menu_facts (recipe_id, facts, basis, steps_version, proposed_by, proposed_by_key)
       values ('recipe-laks', '{}', 'versjon 1', 'steg 1', 'tråd', $1) returning id`,
      [key],
    );
    return rows[0]!.id;
  };
  const review = async (id: string, approve: boolean, key = controller) => {
    const { rows } = await pool.query<{ result: unknown }>(
      "select review_recipe_menu_facts($1, $2, $3, 'kontroll', 'Kontrollert.') as result",
      [id, approve, key],
    );
    return rows[0]!.result;
  };
  const statuses = async () =>
    (
      await pool.query<{ status: string }>(
        "select status from recipe_menu_facts order by proposed_at, id",
      )
    ).rows.map(({ status }) => status);

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL as string);
    await applyMigrations(pool);
  }, 60_000);
  beforeEach(async () => {
    await clear();
    worker = await addKey("tråd", "kunnskap");
    controller = await addKey("kontrollør", "kontroll");
  });
  afterAll(async () => {
    await clear();
    await pool.end();
  });

  it("har høyst ett forslag til kontroll og én gjeldende vurdering", async () => {
    const first = await propose();
    await expect(propose()).rejects.toThrow(/recipe_menu_facts_current_uq/);
    expect(await review(first, true)).toEqual({ ok: true });
    const second = await propose();
    expect(await statuses()).toEqual(["approved", "awaiting_review"]);
    expect(await review(second, true)).toEqual({ ok: true });
    expect(await statuses()).toEqual(["replaced", "approved"]);
  });

  it("lar det godkjente stå når et nytt forslag underkjennes", async () => {
    await review(await propose(), true);
    expect(await review(await propose(), false)).toEqual({ ok: true });
    expect(await statuses()).toEqual(["approved", "rejected"]);
  });

  it("tåler samme svar to ganger, men ikke et nytt svar på et avgjort forslag", async () => {
    const id = await propose();
    await review(id, true);
    expect(await review(id, true)).toEqual({ ok: true });
    expect(await review(id, false)).toEqual({ ok: false, code: "already_decided" });
    expect(await statuses()).toEqual(["approved"]);
  });

  it("krever en kontrollør som ikke har laget forslaget", async () => {
    const id = await propose();
    expect(await review(id, true, worker)).toEqual({ ok: false, code: "forbidden" });
    await pool.query("update recipe_menu_facts set proposed_by_key = $1", [controller]);
    expect(await review(id, true)).toEqual({ ok: false, code: "same_agent" });
    expect(await statuses()).toEqual(["awaiting_review"]);
  });
});

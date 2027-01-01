// Skjul og vis igjen mot en ekte Postgres (#612): reglene og historikken ligger i databasefunksjonen.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "../testing/postgres";
import { SupabaseRecipeAdminStateRepository } from "./recipeAdminStateRepository";

const connectionString = process.env.DATABASE_URL;
const MIGRATION = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../supabase/migrations/20270101210000_recipe_visibility_audit.sql",
);

describe.skipIf(!connectionString)("synligheten til en oppskrift", () => {
  let pool: PgPool;
  let repo: SupabaseRecipeAdminStateRepository;

  beforeAll(async () => {
    pool = createPgPool(connectionString!);
    await applyMigrations(pool);
    repo = new SupabaseRecipeAdminStateRepository({
      change: async (args) =>
        (
          await pool.query(`select set_recipe_visibility($1, $2, $3, $4, $5) as svar`, [
            args.p_slug,
            args.p_action,
            args.p_actor,
            args.p_note,
            args.p_hidden_at,
          ])
        ).rows[0].svar,
      selectAll: async () => (await pool.query("select * from recipe_admin_state")).rows,
      selectHistory: async (slug) =>
        (
          await pool.query(
            "select * from recipe_visibility_audit where recipe_slug = $1 order by recorded_at desc",
            [slug],
          )
        ).rows,
    });
  }, 60_000);
  beforeEach(() => pool.query("truncate recipe_admin_state, recipe_visibility_audit"));
  afterAll(() => pool?.end());

  const NEVER = "2020-01-01T00:00:00.000Z";
  const change = (action: "hide" | "delete", actor = "redaktør") =>
    repo.change({ slug: "tzatziki", action, actor });
  const hiddenAt = async () => (await repo.list())[0]?.updatedAt ?? NEVER;
  const restore = async (seen?: string, actor = "redaktør") =>
    repo.change({
      slug: "tzatziki",
      action: "restore",
      hiddenAt: seen ?? (await hiddenAt()),
      actor,
    });
  const state = async () => (await repo.list()).map((row) => row.state);
  const events = async () => (await repo.history("tzatziki")).map((entry) => entry.event);

  it("kan skjules og vises igjen, og historikken sier hvem som gjorde hva", async () => {
    expect(await change("hide", "kari")).toEqual({ ok: true, changed: true });
    expect(await state()).toEqual(["hidden"]);
    expect(await restore(undefined, "ola")).toEqual({ ok: true, changed: true });
    expect(await state()).toEqual([]);
    expect(
      (await repo.history("tzatziki")).map(({ event, reviewedBy }) => [event, reviewedBy]),
    ).toEqual([
      ["restored", "ola"],
      ["hidden", "kari"],
    ]);
  });

  it("gjør ingenting andre gang, heller ikke når to trykker samtidig", async () => {
    const answers = await Promise.all([change("hide"), change("hide"), change("hide")]);
    expect(answers.filter((answer) => answer.ok && answer.changed)).toHaveLength(1);
    expect(await events()).toEqual(["hidden"]);
    await restore();
    expect(await restore()).toEqual({ ok: true, changed: false });
    expect(await events()).toEqual(["restored", "hidden"]);
  });

  it("opphever ikke en nyere skjuling fra en gammel side", async () => {
    await change("hide", "første");
    const seen = await hiddenAt();
    await restore(seen);
    await pool.query("select pg_sleep(0.01)");
    await change("hide", "andre");
    expect(await restore(seen)).toEqual({ ok: false, code: "stale" });
    expect(await state()).toEqual(["hidden"]);
    expect(await events()).toEqual(["hidden", "restored", "hidden"]);
    expect(await restore()).toEqual({ ok: true, changed: true });
  });

  it("godtar tidspunktet slik databasen skriver det, og avviser når det mangler", async () => {
    await change("hide");
    const { rows } = await pool.query(
      `select set_recipe_visibility('tzatziki', 'restore', null, null, null) as uten, updated_at::text as skrevet from recipe_admin_state`,
    );
    expect(rows[0].uten).toEqual({ ok: false, code: "stale" });
    expect(await restore(rows[0].skrevet)).toEqual({ ok: true, changed: true });
  });

  it("lar en permanent sletting stå, også når noen prøver å skjule den", async () => {
    await change("delete");
    expect(await restore()).toEqual({ ok: false, code: "deleted" });
    expect(await change("hide")).toEqual({ ok: false, code: "deleted" });
    expect(await state()).toEqual(["deleted"]);
    expect(await events()).toEqual(["deleted"]);
  });

  it("gir oppskrifter som alt var skjult, en start på historikken, og bare én gang", async () => {
    await pool.query(
      `insert into recipe_admin_state (recipe_slug, state, updated_at) values ('tzatziki', 'hidden', '2026-12-20T10:00:00Z')`,
    );
    const sql = readFileSync(MIGRATION, "utf8");
    await pool.query(sql);
    await pool.query(sql);
    expect(await repo.history("tzatziki")).toMatchObject([
      { event: "hidden", recordedAt: "2026-12-20T10:00:00.000Z" },
    ]);
  });
});

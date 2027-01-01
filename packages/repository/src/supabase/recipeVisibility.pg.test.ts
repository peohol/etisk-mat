// Skjul og vis igjen mot en ekte Postgres (#612): reglene og historikken ligger i databasefunksjonen.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RecipeVisibilityAction } from "@etisk-mat/domain";
import { applyMigrations, createPgPool, type PgPool } from "../testing/postgres";
import { SupabaseRecipeAdminStateRepository } from "./recipeAdminStateRepository";

const connectionString = process.env.DATABASE_URL;
const MIGRATION = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../supabase/migrations/20270101190000_recipe_visibility_audit.sql",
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
          await pool.query(`select set_recipe_visibility($1, $2, $3, $4) as svar`, [
            args.p_slug,
            args.p_action,
            args.p_actor,
            args.p_note,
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

  const change = (action: RecipeVisibilityAction, actor = "redaktør") =>
    repo.change({ slug: "tzatziki", action, actor });
  const state = async () => (await repo.list()).map((row) => row.state);
  const events = async () => (await repo.history("tzatziki")).map((entry) => entry.event);

  it("kan skjules og vises igjen, og historikken sier hvem som gjorde hva", async () => {
    expect(await change("hide", "kari")).toEqual({ ok: true, changed: true });
    expect(await state()).toEqual(["hidden"]);
    expect(await change("restore", "ola")).toEqual({ ok: true, changed: true });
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
    await change("restore");
    expect(await change("restore")).toEqual({ ok: true, changed: false });
    expect(await events()).toEqual(["restored", "hidden"]);
  });

  it("lar en permanent sletting stå, også når noen prøver å skjule den", async () => {
    await change("delete");
    for (const action of ["restore", "hide"] as const) {
      expect(await change(action)).toEqual({ ok: false, code: "deleted" });
    }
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

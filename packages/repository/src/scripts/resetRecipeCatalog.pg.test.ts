// Integrasjonstest (produksjonsklargjøring Fase 2): verifiserer at `reset:recipe-catalog` tømmer
// KUN oppskrifts-siden og lar hele ingrediens-/Matvaretabellen-korpuset stå urørt – mot en EPHEMERAL
// Postgres med det ekte skjemaet (alle migrasjonene). Ingen live Supabase, ingen secrets.
//
// Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`).

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigrations,
  countRows,
  createPgPool,
  PG_WRITE_TIMEOUT_MS,
  truncateAll,
  type PgPool,
} from "../testing/postgres";
import { createPgRepositories } from "../testing/pgStores";
import { createFixtureIdToUuidMapper } from "../import/idMapping";
import { loadPipelineCorpus, seedPublishedCorpus } from "../import/publishedCorpusSeed";
import { runResetRecipeCatalog } from "./resetRecipeCatalog";

const DATABASE_URL = process.env.DATABASE_URL;

/** Overleggstabeller utenfor truncateAll (testing/postgres) som denne testen selv rydder. */
const OVERLAY_TABLES = [
  "entity_images",
  "favorites",
  "recipe_admin_state",
  "recipe_visibility_audit",
  "recipe_overrides",
  "recipe_override_audit",
  "recipe_review_decisions",
  "recipe_submissions",
  "review_resolutions",
  "review_resolution_audit",
  "shopping_lists",
  "user_ratings",
];

describe.skipIf(!DATABASE_URL)(
  "reset:recipe-catalog mot ephemeral Postgres (sletter kun oppskrifts-siden)",
  () => {
    let pool: PgPool;
    const mapId = createFixtureIdToUuidMapper();
    const raw = loadPipelineCorpus();

    beforeAll(async () => {
      pool = createPgPool(DATABASE_URL as string);
      await truncateAll(pool).catch(() => undefined);
      await applyMigrations(pool);
    }, 60_000);

    afterAll(async () => {
      await truncateAll(pool).catch(() => undefined);
      await pool.end();
    });

    beforeEach(async () => {
      await truncateAll(pool);
      await pool.query(`truncate table ${OVERLAY_TABLES.join(", ")} cascade`);
    });

    it(
      "tømmer oppskrifts-tabellene og beholder ingredienser + Matvaretabellen-korpuset, idempotent",
      { timeout: PG_WRITE_TIMEOUT_MS },
      async () => {
        // 1) Seed det EKTE publiserte korpuset (Matvaretabellen-import → kilder → oppskrifter).
        const repos = createPgRepositories(pool);
        const seedResult = await seedPublishedCorpus(repos, { raw, mapId });
        expect(seedResult.errors).toEqual([]);

        const recipesBefore = await countRows(pool, "recipes");
        const ingredientsBefore = await countRows(pool, "ingredients");
        const evidenceBefore = await countRows(pool, "evidence_items");
        const snapshotsBefore = await countRows(pool, "source_snapshots");
        const attributeProvenanceBefore = await countRows(pool, "attribute_provenance");
        expect(recipesBefore).toBeGreaterThan(0);
        expect(ingredientsBefore).toBeGreaterThan(0);

        // 2) Legg på overleggs-/brukerdata på BEGGE sider (oppskrift + ingrediens).
        const now = new Date().toISOString();
        const recipeRow = await pool.query<{ id: string; slug: string }>(
          "select id, slug from recipes limit 1",
        );
        const recipeId = recipeRow.rows[0]!.id;
        const recipeSlug = recipeRow.rows[0]!.slug;
        const ingredientRow = await pool.query<{ id: string }>(
          "select id from ingredients limit 1",
        );
        const ingredientId = ingredientRow.rows[0]!.id;
        const userId = randomUUID();

        // Skårer på begge sider (minimal gyldig rad).
        for (const [subjectType, subjectId] of [
          ["recipe", recipeId],
          ["ingredient", ingredientId],
        ] as const) {
          await pool.query(
            `insert into scores (id, subject_type, subject_id, dimension, basis, value, confidence,
               formula_version, computed_at, explanation)
             values ($1, $2, $3, 'health', 'per_100g', 50, 0.5, 'health@1.3.0', $4, '{}'::jsonb)`,
            [randomUUID(), subjectType, subjectId, now],
          );
        }
        // Bilder + favoritter på begge sider.
        await pool.query(
          `insert into entity_images (entity_type, entity_id, storage_path, width, height, source_kind)
           values ('recipe', $1, 'recipes/x.webp', 1200, 800, 'manual_upload'),
                  ('ingredient', $2, 'ingredients/y.webp', 1200, 800, 'manual_upload')`,
          [recipeSlug, ingredientId],
        );
        await pool.query(
          `insert into favorites (id, user_id, kind, subject_id, created_at)
           values ($1, $2, 'recipe', $3, $4), ($5, $2, 'ingredient', $6, $4)`,
          [randomUUID(), userId, recipeId, now, randomUUID(), ingredientId],
        );
        // Brukervurdering (cascader med recipes), handleliste, pipeline-/admin-overlegg.
        await pool.query(
          `insert into user_ratings (id, user_id, recipe_id, stars, created_at, updated_at)
           values ($1, $2, $3, 5, $4, $4)`,
          [randomUUID(), userId, recipeId, now],
        );
        await pool.query(
          `insert into shopping_lists (user_id, planned_recipes, checked_ingredient_ids, updated_at)
           values ($1, $2::jsonb, $3::jsonb, $4)`,
          [
            userId,
            JSON.stringify([{ recipeId: recipeSlug, servings: 2 }]),
            JSON.stringify(["ing-x"]),
            now,
          ],
        );
        await pool.query(`select set_recipe_visibility($1, 'hide', null, null, null)`, [
          recipeSlug,
        ]);
        await pool.query(
          `insert into recipe_overrides (recipe_id, ingredients) values ($1, '[]'::jsonb)`,
          [recipeSlug],
        );
        await pool.query(
          `insert into recipe_submissions (id, raw_text, status, created_at, updated_at)
           values ($1, 'Testoppskrift i innboksen', 'inbox', $2, $2)`,
          [randomUUID(), now],
        );
        await pool.query(
          `insert into review_resolutions (id, issue_id, action, created_at, updated_at)
           values ($1, 'issue-test-1', 'dismiss', $2, $2)`,
          [randomUUID(), now],
        );

        // 3) Kjør nullstillingen.
        const results = await runResetRecipeCatalog(pool);
        expect(results.find((r) => r.statement === "delete from recipes")?.rowCount).toBe(
          recipesBefore,
        );

        // 4) Oppskrifts-siden er tom …
        for (const table of [
          "recipes",
          "recipe_ingredients",
          "recipe_steps",
          "user_ratings",
          "recipe_admin_state",
          "recipe_visibility_audit",
          "recipe_overrides",
          "recipe_submissions",
          "review_resolutions",
        ]) {
          expect({ table, rows: await countRows(pool, table) }).toEqual({ table, rows: 0 });
        }
        const recipeScores = await pool.query(
          "select count(*)::int as count from scores where subject_type = 'recipe'",
        );
        expect(recipeScores.rows[0].count).toBe(0);
        const recipeImages = await pool.query(
          "select count(*)::int as count from entity_images where entity_type = 'recipe'",
        );
        expect(recipeImages.rows[0].count).toBe(0);
        const recipeFavorites = await pool.query(
          "select count(*)::int as count from favorites where kind = 'recipe'",
        );
        expect(recipeFavorites.rows[0].count).toBe(0);

        // … og ingrediens-siden står NØYAKTIG som før.
        expect(await countRows(pool, "ingredients")).toBe(ingredientsBefore);
        expect(await countRows(pool, "evidence_items")).toBe(evidenceBefore);
        expect(await countRows(pool, "source_snapshots")).toBe(snapshotsBefore);
        expect(await countRows(pool, "attribute_provenance")).toBe(attributeProvenanceBefore);
        const ingredientScores = await pool.query(
          "select count(*)::int as count from scores where subject_type = 'ingredient'",
        );
        expect(ingredientScores.rows[0].count).toBe(1);
        const ingredientImages = await pool.query(
          "select count(*)::int as count from entity_images where entity_type = 'ingredient'",
        );
        expect(ingredientImages.rows[0].count).toBe(1);
        const ingredientFavorites = await pool.query(
          "select count(*)::int as count from favorites where kind = 'ingredient'",
        );
        expect(ingredientFavorites.rows[0].count).toBe(1);
        // Handlelista finnes fortsatt, men de planlagte rettene er nullstilt (avkryssinger beholdt).
        const shoppingList = await pool.query(
          "select planned_recipes, checked_ingredient_ids from shopping_lists where user_id = $1",
          [userId],
        );
        expect(shoppingList.rows[0].planned_recipes).toEqual([]);
        expect(shoppingList.rows[0].checked_ingredient_ids).toEqual(["ing-x"]);

        // 5) Idempotent: andre kjøring er en ren no-op.
        const secondRun = await runResetRecipeCatalog(pool);
        for (const { rowCount } of secondRun) expect(rowCount).toBe(0);
      },
    );
  },
);

// Integrasjonstest: seeder HELE det publiserte korpuset (den faktiske pipeline-køen) gjennom de
// EKTE Supabase-repository-klassene mot en EPHEMERAL Postgres. Ingen live Supabase, ingen secrets.
// Verifiserer at FK-rekkefølgen (Matvaretabellen-import → kilde-records → snapshots → utkast →
// oppskrifter) holder mot det ekte skjemaet, at `published`-CHECK-en (kilde + ikke eksempeldata)
// passerer for ekte oppskrifter, at RPC-ene fungerer, og at re-kjøring er idempotent.
//
// Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  applyMigrations,
  countRows,
  createPgPool,
  PG_WRITE_TIMEOUT_MS,
  truncateAll,
  type PgPool,
} from "../testing/postgres";
import { createPgRepositories } from "../testing/pgStores";
import { createFixtureIdToUuidMapper } from "./idMapping";
import {
  loadPipelineCorpus,
  preparePublishedCorpusSeed,
  seedPublishedCorpus,
} from "./publishedCorpusSeed";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)(
  "Publisert korpus-seed mot ephemeral Postgres (Supabase-repositoryer)",
  () => {
    let pool: PgPool;
    const mapId = createFixtureIdToUuidMapper();
    // Tellinger utledes fra den faktiske køen, så testen ikke blir skjør når korpuset vokser.
    const raw = loadPipelineCorpus();
    const prepared = preparePublishedCorpusSeed(raw, { mapId });
    const expectedRecipes = prepared.recipes.length;
    const expectedLines = prepared.recipes.reduce(
      (sum, recipe) => sum + recipe.ingredients.length,
      0,
    );
    const expectedIngredients =
      matvaretabellenImport.ingredients.length + prepared.ingredientDrafts.length;

    beforeAll(async () => {
      pool = createPgPool(DATABASE_URL as string);
      // CI kjører alle pg-testfilene mot SAMME Postgres (`--no-file-parallelism`), og en tidligere
      // fil etterlater bevis-rader med value_unit-er (mikronæring/tilsatt sukker) som først legges
      // til i migrasjoner ETTER 20260607210000. `applyMigrations` re-kjører alle migrasjonene, og
      // 210000 re-legger en smalere value_unit-CHECK som da brytes av de etterlatte radene. Tøm
      // derfor dataene FØR migrasjonene re-kjøres (catch: tabellene finnes kanskje ikke på fersk DB).
      await truncateAll(pool).catch(() => undefined);
      await applyMigrations(pool);
    }, 60_000);

    afterAll(async () => {
      // Etterlat en ren DB, så en ev. senere pg-testfils migrasjons-re-kjøring ikke brytes (samme
      // grunn som truncate-før-migrering over).
      await truncateAll(pool).catch(() => undefined);
      await pool.end();
    });

    beforeEach(async () => {
      await truncateAll(pool);
    });

    it(
      "skriver hele korpuset med FK-grunnlag og leser det tilbake (alle published, med kilde)",
      { timeout: PG_WRITE_TIMEOUT_MS },
      async () => {
        const repos = createPgRepositories(pool);
        const result = await seedPublishedCorpus(repos, { raw, mapId });

        expect(result.errors).toEqual([]);
        expect(result.wrote).toBe(true);

        expect(await countRows(pool, "recipes")).toBe(expectedRecipes);
        expect(await countRows(pool, "recipe_ingredients")).toBe(expectedLines);
        expect(await countRows(pool, "ingredients")).toBe(expectedIngredients);

        const recipes = await repos.recipes.list();
        expect(recipes).toHaveLength(expectedRecipes);
        for (const recipe of recipes) {
          expect(recipe.status).toBe("published");
          expect(recipe.isExampleData).toBe(false);
          expect(recipe.source.title.length).toBeGreaterThan(0);
          expect(recipe.ingredients.length).toBeGreaterThan(0);
        }

        // Alle linjer peker på en seedet ingrediensrad (FK-ene har håndhevet dette ved skriving).
        const ingredientIds = new Set((await repos.ingredients.list()).map((i) => i.id));
        for (const recipe of recipes) {
          for (const line of recipe.ingredients) {
            expect(ingredientIds.has(line.ingredientId)).toBe(true);
          }
        }

        // Visningsfelter (ADR 0136) round-tripper gjennom RPC + kolonner: minst én oppskrift i
        // korpuset har tilberedningstid + utstyr, og disse må overleve DB-tegningen (ikke droppes).
        const intended = preparePublishedCorpusSeed(raw, { mapId }).recipes;
        const withTime = intended.filter((r) => r.totalTimeMinutes !== undefined);
        const withEquipment = intended.filter((r) => r.equipment.length > 0);
        expect(withTime.length).toBeGreaterThan(0);
        expect(withEquipment.length).toBeGreaterThan(0);
        const byId = new Map(recipes.map((r) => [r.id, r]));
        for (const want of withTime) {
          expect(byId.get(want.id)?.totalTimeMinutes).toBe(want.totalTimeMinutes);
        }
        for (const want of withEquipment) {
          expect(byId.get(want.id)?.equipment).toEqual(want.equipment);
        }
        // Kildens intervall av porsjoner (#674): publiserte oppskrifter har det, og det må overleve.
        expect(intended.some((r) => r.servingsRange !== undefined)).toBe(true);
        for (const want of intended) {
          expect(byId.get(want.id)?.servingsRange).toEqual(want.servingsRange);
        }
        // Linjene er de samme som i filene, så nettstedet regner likt (#924). To felt er bare for pipelinen.
        expect(intended.some((r) => r.ingredients.some((l) => l.sourceLines))).toBe(true);
        for (const want of intended) {
          expect(byId.get(want.id)?.ingredients).toEqual(
            want.ingredients.map(
              ({ confirmedIngredientId: _match, gramPerServing: _portion, ...line }) => line,
            ),
          );
        }
      },
    );

    it(
      "er idempotent: andre kjøring oppdaterer i stedet for å duplisere",
      { timeout: PG_WRITE_TIMEOUT_MS },
      async () => {
        const repos = createPgRepositories(pool);
        await seedPublishedCorpus(repos, { raw, mapId });
        const second = await seedPublishedCorpus(repos, { raw, mapId });

        expect(second.errors).toEqual([]);
        expect(second.wrote).toBe(true);
        for (const phase of second.phases) {
          expect(phase.created).toBe(0);
          expect(phase.updated).toBe(phase.total);
        }
        expect(await countRows(pool, "recipes")).toBe(expectedRecipes);
        expect(await countRows(pool, "recipe_ingredients")).toBe(expectedLines);
        expect(await countRows(pool, "ingredients")).toBe(expectedIngredients);
      },
    );
  },
);

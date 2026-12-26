// Integrasjonstest: seeder eksempeloppskriftene gjennom de EKTE Supabase-repository-klassene mot
// en EPHEMERAL Postgres (samme harness som matvaretabellen.pg.test.ts). Ingen live Supabase, ingen
// secrets. Verifiserer at FK-rekkefølgen (Matvaretabellen-import → snapshots → ingredienser →
// oppskrifter) holder mot det ekte skjemaet, at RPC-ene (insert/upsert_recipe_with_ingredients)
// fungerer, og at re-kjøring er idempotent.
//
// Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`, se .github/workflows/ci.yml).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigrations,
  countRows,
  createPgPool,
  truncateAll,
  type PgPool,
} from "../testing/postgres";
import { createPgRepositories } from "../testing/pgStores";
import { createFixtureIdToUuidMapper } from "./idMapping";
import { seedExampleRecipes } from "./exampleRecipesSeed";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";

const DATABASE_URL = process.env.DATABASE_URL;

const EXPECTED_RECIPES = 3;
const EXPECTED_RECIPE_LINES = 10; // 3 + 3 + 4
// Matvaretabellen-korpuset avledes fra importen (datainnhentingsagenten, ADR 0073). Alle
// eksempelingrediensene har nå en motpart (egg → ing-mvt-egg), så ingen seedes som egne rader.
const EXPECTED_EXAMPLE_INGREDIENTS = 0;
const EXPECTED_RECIPE_SNAPSHOTS = 3; // 3 oppskriftskilder
const EXPECTED_TOTAL_INGREDIENTS =
  matvaretabellenImport.ingredients.length + EXPECTED_EXAMPLE_INGREDIENTS;
const EXPECTED_TOTAL_SNAPSHOTS =
  matvaretabellenTestSnapshot.rows.length + EXPECTED_RECIPE_SNAPSHOTS;

describe.skipIf(!DATABASE_URL)(
  "Eksempeloppskrift-seed mot ephemeral Postgres (Supabase-repositoryer)",
  () => {
    let pool: PgPool;
    // Deterministisk fixture-id → UUID-mapper, delt på tvers av kjøringer (stabil for idempotens).
    const mapId = createFixtureIdToUuidMapper();

    beforeAll(async () => {
      pool = createPgPool(DATABASE_URL as string);
      await applyMigrations(pool);
    }, 60_000);

    afterAll(async () => {
      await pool.end();
    });

    beforeEach(async () => {
      await truncateAll(pool);
    });

    // Seeden skriver hele Matvaretabellen-korpuset (nå med mikronæring + tilsatt sukker, ADR 0100),
    // så raddtallet per ingrediens har vokst kraftig – gi de ekte Postgres-round-trippene romslig
    // margin (samme grunn som idempotens-testen under og matvaretabellen.pg.test sin 30 s).
    it(
      "skriver oppskriftene med FK-grunnlag og leser dem tilbake",
      { timeout: 30_000 },
      async () => {
        const repos = createPgRepositories(pool);
        const result = await seedExampleRecipes(repos, { mapId });

        expect(result.errors).toEqual([]);
        expect(result.wrote).toBe(true);

        // Faktisk lagring: direkte radtelling (Matvaretabellen-import + eksempeldata).
        expect(await countRows(pool, "recipes")).toBe(EXPECTED_RECIPES);
        expect(await countRows(pool, "recipe_ingredients")).toBe(EXPECTED_RECIPE_LINES);
        expect(await countRows(pool, "ingredients")).toBe(EXPECTED_TOTAL_INGREDIENTS);
        expect(await countRows(pool, "source_snapshots")).toBe(EXPECTED_TOTAL_SNAPSHOTS);

        // Les tilbake gjennom repositoryet (full round-trip + revalidering mot domeneskjemaet,
        // inkl. rekonstruksjon av kilden fra source_snapshots).
        const recipes = await repos.recipes.list();
        expect(recipes).toHaveLength(EXPECTED_RECIPES);
        const slugs = new Set(recipes.map((recipe) => recipe.slug));
        expect(slugs).toEqual(
          new Set([
            "eggerore-med-revet-gulrot",
            "rod-linsegryte-med-gulrot",
            "rod-linsegryte-tofu-gulrot-faktagrunnlag",
          ]),
        );
        for (const recipe of recipes) {
          expect(recipe.isExampleData).toBe(true);
          expect(recipe.status).not.toBe("published");
          expect(recipe.ingredients.length).toBeGreaterThan(0);
          expect(recipe.source.title.length).toBeGreaterThan(0);
        }

        // Alle linjer peker på seedede ingrediensrader: Matvaretabellen-motparten (samme
        // UUID-namespace; egg → ing-mvt-egg). FK-ene har allerede håndhevet
        // dette ved skriving; her verifiserer vi round-trip-lesingen.
        const ingredientIds = new Set((await repos.ingredients.list()).map((i) => i.id));
        for (const recipe of recipes) {
          for (const line of recipe.ingredients) {
            expect(ingredientIds.has(line.ingredientId)).toBe(true);
          }
        }
      },
    );

    it(
      "lagrer uspesifisert mengde og seksjoner gjennom RPC-en (ADR 0054)",
      { timeout: 30_000 },
      async () => {
        const repos = createPgRepositories(pool);
        await seedExampleRecipes(repos, { mapId });

        // Bygg videre på en seedet oppskrift: seksjon på en eksisterende linje + en ny
        // uspesifisert linje (gjenbruker en seedet ingrediens-id for FK-grunnlag).
        const [seeded] = await repos.recipes.list();
        if (!seeded) throw new Error("Forventet minst én seedet oppskrift.");
        const firstLine = seeded.ingredients[0];
        if (!firstLine) throw new Error("Forventet minst én ingredienslinje.");
        await repos.recipes.upsert({
          ...seeded,
          ingredients: [
            {
              ingredientId: firstLine.ingredientId,
              displayQuantity: 3,
              displayQuantityMin: 2,
              displayUnit: "stk",
              optional: false,
              section: "Tomatsaus",
            },
            {
              ingredientId: firstLine.ingredientId,
              unspecifiedQuantity: true,
              note: "etter behov",
              section: "Tomatsaus",
            },
          ],
        });

        const restored = await repos.recipes.getById(seeded.id);
        expect(restored.ingredients).toHaveLength(2);
        expect(restored.ingredients[0]?.section).toBe("Tomatsaus");
        // Intervall (#616): begge verdiene lagres, og linjen uten intervall har ingen nedre verdi.
        expect(restored.ingredients[0]).toMatchObject({
          displayQuantity: 3,
          displayQuantityMin: 2,
        });
        expect(restored.ingredients[1]?.displayQuantityMin).toBeUndefined();
        expect(restored.ingredients[1]?.unspecifiedQuantity).toBe(true);
        expect(restored.ingredients[1]?.displayQuantity).toBeUndefined();
        expect(restored.ingredients[1]?.note).toBe("etter behov");
      },
    );

    // To fulle seed-runder mot ephemeral Postgres kan ta >5 s på trege CI-runnere
    // (flaky timeout observert ved 5,36 s) – gi testen romslig margin.
    it(
      "er idempotent: andre kjøring oppdaterer i stedet for å duplisere",
      { timeout: 30_000 },
      async () => {
        const repos = createPgRepositories(pool);
        await seedExampleRecipes(repos, { mapId });
        const second = await seedExampleRecipes(repos, { mapId });

        expect(second.errors).toEqual([]);
        expect(second.wrote).toBe(true);
        for (const phase of second.phases) {
          expect(phase.created).toBe(0);
          expect(phase.updated).toBe(phase.total);
        }

        // Radtall uendret etter andre kjøring.
        expect(await countRows(pool, "recipes")).toBe(EXPECTED_RECIPES);
        expect(await countRows(pool, "recipe_ingredients")).toBe(EXPECTED_RECIPE_LINES);
        expect(await countRows(pool, "ingredients")).toBe(EXPECTED_TOTAL_INGREDIENTS);
        expect(await countRows(pool, "source_snapshots")).toBe(EXPECTED_TOTAL_SNAPSHOTS);
      },
    );
  },
);

// Integrasjonstest for datarettingen 20261229110000 (#959): redaktørendringen av gresk salat får ny fremgangsmåte,
// ingrediensene står urørt, og endringen kan angres. Kjøres KUN når DATABASE_URL er satt (ephemeral Postgres).
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  completeGeneratedSteps,
  deriveRecipeEquipment,
  instructionSteps,
  planOverrideUndo,
  RecipeOverride,
  RecipeStep,
  type RecipeIngredient,
} from "@etisk-mat/domain";
import { applyMigrations, createPgPool, type PgPool } from "../testing/postgres";
import {
  fromRecipeOverrideAuditRow,
  type RecipeOverrideAuditRow,
} from "../supabase/recipeOverrideAuditRow";

const DATABASE_URL = process.env.DATABASE_URL;
const SQL = readFileSync(
  new URL(
    "../../../../supabase/migrations/20261229110000_gresk_salat_nye_steg_i_redaktorendring.sql",
    import.meta.url,
  ),
  "utf8",
);
const KNOWN_VERSION = "2026-12-26T06:00:04.719935+00:00";

const LINES = [
  ["ing-mvt-vannmelon", "Vannmelon", 200, "g"],
  ["ing-mvt-feta", "Feta", 200, "g"],
  ["ing-rodlok", "Rødløk", 0.5, "stk"],
  ["ing-mvt-olivenolje", "Olivenolje", 75, "ml"],
  ["ing-mvt-balsamicoeddik", "Balsamicoeddik", 75, "ml"],
  ["ing-mvt-havsalt", "Havsalt", 0.5, "ts"],
  ["ing-mvt-pepper", "Pepper", 0.5, "ts"],
] as const;
const INGREDIENTS = LINES.map(([ingredientId, , displayQuantity, displayUnit]) => ({
  ingredientId,
  displayQuantity,
  displayUnit,
  optional: false,
  ...(displayUnit === "stk"
    ? {}
    : displayUnit === "ts"
      ? { canonicalQuantity: displayQuantity * 5, canonicalUnit: "ml" }
      : { canonicalQuantity: displayQuantity, canonicalUnit: displayUnit }),
}));
const PRESENTATION = {
  structuredSteps: [
    "s-ingredienser",
    "s-utstyr",
    "s-melon",
    "s-lok",
    "s-feta",
    "s-bland",
    "s-server",
  ].map((id, order) => RecipeStep.parse({ id, order, kind: "prep", text: `Gammel tekst ${id}.` })),
};
const NEW_STEPS = RecipeStep.array().parse(JSON.parse(SQL.split("$steg$")[1]!));

describe("de nye stegene for gresk salat (#959)", () => {
  it("er slik koden selv ville lagret dem", () => {
    const lines = LINES.map(([, name], index) => ({
      line: INGREDIENTS[index] as RecipeIngredient,
      ingredient: { name } as never,
    }));
    expect(completeGeneratedSteps(instructionSteps(NEW_STEPS), lines)).toEqual(NEW_STEPS);
  });

  it("bruker alle ingrediensene", () => {
    const used = instructionSteps(NEW_STEPS).flatMap((step) =>
      step.ingredientRefs.map((ref) => ref.recipeIngredientPosition),
    );
    expect([...new Set(used)].sort()).toEqual(LINES.map((_, index) => index));
  });
});

describe.skipIf(!DATABASE_URL)("ny fremgangsmåte i redaktørendringen av gresk salat (#959)", () => {
  let pool: PgPool;
  const migrate = () => pool.query(SQL);
  const seed = (updatedAt: string, presentation: object = PRESENTATION) =>
    pool.query(
      `insert into recipe_overrides (recipe_id, ingredients, presentation, updated_by, created_at, updated_at)
       values ('recipe-gresk-salat', $1, $2, 'redaktør', $3, $3)`,
      [JSON.stringify(INGREDIENTS), JSON.stringify(presentation), updatedAt],
    );
  const current = async () =>
    (await pool.query("select * from recipe_overrides where recipe_id = 'recipe-gresk-salat'"))
      .rows[0];
  const audit = async (): Promise<RecipeOverrideAuditRow[]> =>
    (await pool.query("select * from recipe_override_audit order by recorded_at")).rows;
  const clear = () => pool.query("truncate table recipe_overrides, recipe_override_audit");

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL as string);
    await applyMigrations(pool);
  }, 60_000);
  beforeEach(clear);
  afterAll(async () => {
    await clear();
    await pool.end();
  });

  it("bytter stegene, lar ingrediensene stå og kan angres", async () => {
    await seed(KNOWN_VERSION);
    await migrate();
    const row = await current();
    expect(row.ingredients).toEqual(INGREDIENTS);
    expect(row.presentation.structuredSteps).toEqual(NEW_STEPS);
    // Leseren ser utstyret stegene bruker, ikke de gamle bollene på oppskriften.
    expect(row.presentation.equipment).toEqual(deriveRecipeEquipment(instructionSteps(NEW_STEPS)));
    expect(row.presentation.equipment).toHaveLength(6);
    const parsed = RecipeOverride.safeParse({
      recipeId: row.recipe_id,
      ingredients: row.ingredients,
      presentation: row.presentation,
    });
    expect(parsed.error?.issues).toBeUndefined();

    const plan = planOverrideUndo((await audit()).map(fromRecipeOverrideAuditRow), {
      ingredients: row.ingredients,
      presentation: row.presentation,
    });
    expect(plan?.restoreTo?.presentation).toEqual(PRESENTATION);
  });

  it("gjør ingenting når den kjøres på nytt", async () => {
    await seed(KNOWN_VERSION);
    await migrate();
    const first = await current();
    await migrate();
    expect(await current()).toEqual(first);
    expect(await audit()).toHaveLength(1);
  });

  it("rører ikke en nyere versjon", async () => {
    await seed("2026-12-28T05:00:00+00:00");
    await migrate();
    expect((await current()).presentation).toEqual(PRESENTATION);
    expect(await audit()).toHaveLength(0);
  });
});

// Integrasjonstest for datarettingen 20261226060000 (#649): redaktørendringen av gresk salat får rødløk,
// resten står urørt, og endringen kan angres. Kjøres KUN når DATABASE_URL er satt (ephemeral Postgres).
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { planOverrideUndo, RecipeOverride } from "@etisk-mat/domain";
import { applyMigrations, createPgPool, type PgPool } from "../testing/postgres";
import {
  fromRecipeOverrideAuditRow,
  type RecipeOverrideAuditRow,
} from "../supabase/recipeOverrideAuditRow";

const DATABASE_URL = process.env.DATABASE_URL;
const MIGRATION = new URL(
  "../../../../supabase/migrations/20261226060000_gresk_salat_rodlok_i_redaktorendring.sql",
  import.meta.url,
);
const KNOWN_VERSION = "2026-07-05T11:34:41.052419+00:00";

const g = (ingredientId: string, displayQuantity: number) => ({
  optional: false,
  displayUnit: "g",
  ingredientId,
  canonicalUnit: "g",
  displayQuantity,
  canonicalQuantity: displayQuantity,
});
const INGREDIENTS = [
  { ...g("ing-mvt-vannmelon", 200), form: "i biter" },
  g("ing-mvt-feta", 200),
  {
    form: "i tynne skiver",
    optional: false,
    displayUnit: "stk",
    ingredientId: "ing-mvt-lok",
    displayQuantity: 0.5,
  },
];
const step = (id: string, order: number, text: string, extra: object = {}) => ({
  id,
  kind: "prep",
  text,
  order,
  dependsOn: [],
  equipment: [],
  ingredientRefs: [],
  usesContainerIds: [],
  introducesContainers: [],
  ...extra,
});
const PRESENTATION = {
  structuredSteps: [
    step(
      "s-ingredienser",
      0,
      "Finn frem alt du trenger: vannmelon, feta, løk, olivenolje, balsamicoeddik, havsalt og pepper.",
      { kind: "gather_ingredients" },
    ),
    step(
      "s-utstyr",
      1,
      "Finn frem utstyret: en stor salatbolle, en liten bolle til løken, en liten bolle til fetaen, et dørslag, et målebeger til dressingen, en liten skål til krydderet, kniv og skjærefjøl.",
      { kind: "gather_equipment", equipment: ["liten bolle til løk"] },
    ),
    step("s-melon", 2, "Del vannmelonen i passe biter og ha dem i den store salatbollen."),
    step(
      "s-lok",
      3,
      "Skjær løken i tynne skiver. Skyll skivene i kaldt vann i dørslaget og ha dem i en liten bolle.",
      { introducesContainers: [{ id: "lokbolle", label: "løkbollen" }] },
    ),
    step(
      "s-bland",
      4,
      "Rett før servering: ha løk og feta i salatbollen sammen med vannmelonen. Hell over olivenolje og vend ingrediensene forsiktig.",
      { kind: "combine" },
    ),
  ],
};

describe.skipIf(!DATABASE_URL)("rødløk i redaktørendringen av gresk salat (#649)", () => {
  let pool: PgPool;
  const migrate = () => pool.query(readFileSync(MIGRATION, "utf8"));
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

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL as string);
    await applyMigrations(pool);
  }, 60_000);
  beforeEach(async () => {
    await pool.query("truncate table recipe_overrides, recipe_override_audit");
  });
  afterAll(async () => {
    await pool.query("truncate table recipe_overrides, recipe_override_audit");
    await pool.end();
  });

  it("retter linjen og de fire stegtekstene, og ingenting annet", async () => {
    await seed(KNOWN_VERSION);
    await migrate();
    const row = await current();

    const expectedIngredients = structuredClone(INGREDIENTS);
    expectedIngredients[2]!.ingredientId = "ing-rodlok";
    expect(row.ingredients).toEqual(expectedIngredients);

    const texts = row.presentation.structuredSteps.map((s: { text: string }) => s.text);
    expect(texts[0]).toContain("feta, rødløk, olivenolje");
    expect(texts[1]).toContain("en liten bolle til rødløken, en liten bolle til fetaen");
    expect(texts[3]).toMatch(/^Skjær rødløken i tynne skiver\./);
    expect(texts[4]).toContain("ha rødløk og feta i salatbollen");
    // Alt annet enn tekstene er likt, også utstyr og beholdernavn.
    const withoutText = (steps: Array<{ text: string }>) =>
      steps.map((s) => ({ ...s, text: s.text.replaceAll("rødløk", "løk") }));
    expect(withoutText(row.presentation.structuredSteps)).toEqual(PRESENTATION.structuredSteps);

    expect(
      RecipeOverride.safeParse({
        recipeId: row.recipe_id,
        ingredients: row.ingredients,
        presentation: row.presentation,
      }).success,
    ).toBe(true);
  });

  it("legger forrige versjon i revisjonssporet, så «Angre siste endring» gjenoppretter den", async () => {
    await seed(KNOWN_VERSION);
    await migrate();
    const row = await current();
    const plan = planOverrideUndo((await audit()).map(fromRecipeOverrideAuditRow), {
      ingredients: row.ingredients,
      presentation: row.presentation,
    });
    expect(plan?.restoreTo?.ingredients).toEqual(INGREDIENTS);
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

  it("rører ikke en nyere versjon eller en rad med andre tekster", async () => {
    await seed("2026-12-26T05:00:00+00:00");
    await migrate();
    expect((await current()).ingredients).toEqual(INGREDIENTS);
    await pool.query("truncate table recipe_overrides");

    const edited = structuredClone(PRESENTATION);
    edited.structuredSteps[3]!.text = "Skjær løken grovt.";
    await seed(KNOWN_VERSION, edited);
    await migrate();
    expect((await current()).ingredients).toEqual(INGREDIENTS);
    expect(await audit()).toHaveLength(0);
  });
});

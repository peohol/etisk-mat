import { describe, expect, it } from "vitest";
import { Recipe, SourceMetadata } from "@etisk-mat/domain";
import { fromRecipeRow, toRecipeIngredientRow, toRecipeRow } from "./recipeRow";

const SOURCE = SourceMetadata.parse({
  id: "22222222-2222-4222-8222-222222222222",
  sourceType: "other",
  title: "Demo-kilde",
  url: "https://www.etiskmat.no/egne-oppskrifter/demo",
  publisher: "Etisk Mat",
  retrievedAt: "2026-06-20T00:00:00.000Z",
  retrievalMethod: "manual",
  reliabilityTier: "high",
  license: "Eget originalinnhold.",
});

function buildRecipe(): Recipe {
  return Recipe.parse({
    id: "11111111-1111-4111-8111-111111111111",
    title: "Demo-rett",
    slug: "demo-rett",
    description: "En demo-rett.",
    servings: 2,
    totalTimeMinutes: 25,
    equipment: ["Stekepanne", "Visp"],
    preparationSteps: ["Hakk hvitløken"],
    cookingSteps: ["Stek alt sammen"],
    steps: ["Hakk hvitløk", "Stek alt sammen"],
    structuredSteps: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        order: 0,
        kind: "combine",
        text: "Bland alt i røreskålen",
        equipment: ["Visp"],
        introducesContainers: [{ id: "roreskal", label: "røreskål" }],
        usesContainerIds: ["roreskal"],
      },
    ],
    ingredients: [
      {
        ingredientId: "44444444-4444-4444-8444-444444444444",
        displayQuantity: 2,
        displayUnit: "stk",
        countedUnit: "fedd",
        form: "finhakket",
        optional: false,
      },
    ],
    source: SOURCE,
    scores: [],
    tags: ["middag"],
    status: "published",
    isExampleData: false,
    createdAt: "2026-06-20T00:00:00.000Z",
    updatedAt: "2026-06-20T00:00:00.000Z",
  });
}

describe("recipeRow: anslått antall porsjoner (#674)", () => {
  it("bevarer at antallet er et godkjent anslag", () => {
    const row = toRecipeRow({
      ...buildRecipe(),
      servingsNotInSource: true,
      servingsEstimateApproved: true,
    });
    expect(
      fromRecipeRow(row, [toRecipeIngredientRow(buildRecipe().ingredients[0]!)], SOURCE),
    ).toMatchObject({ servings: 2, servingsNotInSource: true, servingsEstimateApproved: true });
  });

  it("bevarer intervallet kilden oppgir", () => {
    const row = toRecipeRow({ ...buildRecipe(), servingsRange: { min: 1, max: 2 } });
    expect(row).toMatchObject({ servings: 2, servings_min: 1, servings_max: 2 });
    expect(
      fromRecipeRow(row, [toRecipeIngredientRow(buildRecipe().ingredients[0]!)], SOURCE),
    ).toMatchObject({ servings: 2, servingsRange: { min: 1, max: 2 } });
  });

  it("leser en rad uten feltene som et antall fra kilden", () => {
    const {
      servings_min: _min,
      servings_max: _max,
      servings_not_in_source: _origin,
      servings_estimate_approved: _approved,
      ...old
    } = toRecipeRow(buildRecipe());
    const recipe = fromRecipeRow(
      old as ReturnType<typeof toRecipeRow>,
      [toRecipeIngredientRow(buildRecipe().ingredients[0]!)],
      SOURCE,
    );
    expect(recipe.servingsNotInSource).toBeUndefined();
    expect(recipe.servingsRange).toBeUndefined();
  });
});

describe("recipeRow visningsfelter (ADR 0136)", () => {
  it("toRecipeRow tar med tilberedningstid, utstyr, prep/cook-steg og strukturerte steg", () => {
    const row = toRecipeRow(buildRecipe());
    expect(row.total_time_minutes).toBe(25);
    expect(row.equipment).toEqual(["Stekepanne", "Visp"]);
    expect(row.preparation_steps).toEqual(["Hakk hvitløken"]);
    expect(row.cooking_steps).toEqual(["Stek alt sammen"]);
    expect(row.structured_steps).toHaveLength(1);
    expect(row.structured_steps?.[0]?.kind).toBe("combine");
  });

  it("toRecipeIngredientRow tar med countedUnit og form", () => {
    const line = toRecipeIngredientRow(buildRecipe().ingredients[0]!);
    expect(line.counted_unit).toBe("fedd");
    expect(line.form).toBe("finhakket");
  });

  it("bevarer hvor mye av vekten som spises (#868)", () => {
    const recipe = buildRecipe();
    const edibleWeight = { fraction: 0.74, foodId: "03.332" };
    const [line] = recipe.ingredients;
    const weighed = {
      ...line!,
      displayUnit: "g" as const,
      displayQuantity: 1350,
      canonicalQuantity: 1350,
      canonicalUnit: "g" as const,
      countedUnit: undefined,
      edibleWeight,
    };
    const row = toRecipeIngredientRow(weighed);
    expect(fromRecipeRow(toRecipeRow(recipe), [row], SOURCE).ingredients[0]).toMatchObject({
      edibleWeight,
    });
    // En rad fra før kolonnene fantes, er ikke avgjort.
    const { edible_fraction: _fraction, edible_fraction_food_id: _food, ...older } = row;
    const restored = fromRecipeRow(toRecipeRow(recipe), [older as typeof row], SOURCE);
    expect(restored.ingredients[0]!.edibleWeight).toBeUndefined();
  });

  it("bevarer butikkvaren andelen uten væske er hentet fra (#910)", () => {
    const recipe = buildRecipe();
    const edibleWeight = { fraction: 0.61, productEan: "7035620045745" };
    const row = toRecipeIngredientRow({
      ...recipe.ingredients[0]!,
      displayUnit: "g",
      displayQuantity: 420,
      canonicalQuantity: 420,
      canonicalUnit: "g",
      countedUnit: undefined,
      edibleWeight,
    });
    expect(row).toMatchObject({
      edible_fraction_food_id: null,
      edible_fraction_ean: "7035620045745",
    });
    const restored = fromRecipeRow(toRecipeRow(recipe), [row], SOURCE).ingredients[0]!;
    expect(restored.edibleWeight).toEqual(edibleWeight);
  });

  it("lagrer rollen i en panering, men aldri en utregnet andel (#869)", () => {
    const recipe = buildRecipe();
    const [line] = recipe.ingredients;
    const row = toRecipeIngredientRow({ ...line!, coating: { role: "flour", fraction: 0.2 } });
    expect(row.coating_role).toBe("flour");
    const [restored] = fromRecipeRow(toRecipeRow(recipe), [row], SOURCE).ingredients;
    expect(restored!.coating).toEqual({ role: "flour" });
    const { coating_role: _role, ...older } = row;
    const [before] = fromRecipeRow(toRecipeRow(recipe), [older as typeof row], SOURCE).ingredients;
    expect(before!.coating).toBeUndefined();
  });

  it("lagrer kildens ordlyd og de andre feltene beregningen leser (#924)", () => {
    const recipe = buildRecipe();
    const details = {
      condition: "hermetisert",
      cookingWater: { use: "poured_off" as const },
      isGarnish: false,
      measuredAs: "dry" as const,
      sourceLines: ["2 large potatoes"],
      weightWithLiquid: true as const,
    };
    const line = { ...recipe.ingredients[0]!, ...details };
    // Koblingen og standardporsjonen er bare for pipelinen.
    const row = toRecipeIngredientRow({ ...line, confirmedIngredientId: "x", gramPerServing: 55 });
    expect(row.line_details).toEqual(details);
    const restore = (stored: typeof row) =>
      fromRecipeRow(toRecipeRow(recipe), [stored], SOURCE).ingredients[0]!;
    expect(restore(row)).toEqual(line);
    const accepted = {
      ingredientId: line.ingredientId,
      optional: false,
      unspecifiedQuantity: true as const,
      unspecifiedAccepted: true as const,
    };
    expect(restore(toRecipeIngredientRow(accepted))).toEqual(accepted);
    // Eldre rader, og rader fra en database uten kolonnen, har ingen av feltene.
    const { line_details: _details, ...older } = row;
    expect(restore(older as typeof row)).not.toHaveProperty("sourceLines");
    expect(toRecipeIngredientRow(recipe.ingredients[0]!).line_details).toBeNull();
  });

  it("round-trip bevarer alle visningsfelter", () => {
    const recipe = buildRecipe();
    const row = toRecipeRow(recipe);
    const lines = recipe.ingredients.map(toRecipeIngredientRow);
    const restored = fromRecipeRow(row, lines, SOURCE);

    expect(restored.totalTimeMinutes).toBe(25);
    expect(restored.equipment).toEqual(["Stekepanne", "Visp"]);
    expect(restored.preparationSteps).toEqual(["Hakk hvitløken"]);
    expect(restored.cookingSteps).toEqual(["Stek alt sammen"]);
    expect(restored.structuredSteps).toHaveLength(1);
    expect(restored.structuredSteps?.[0]?.text).toBe("Bland alt i røreskålen");
    // Navngitte beholdere koblet til steg (ADR 0145) rir med i structured_steps-jsonb-en.
    expect(restored.structuredSteps?.[0]?.introducesContainers).toEqual([
      { id: "roreskal", label: "røreskål" },
    ]);
    expect(restored.structuredSteps?.[0]?.usesContainerIds).toEqual(["roreskal"]);
    expect(restored.ingredients[0]?.countedUnit).toBe("fedd");
    expect(restored.ingredients[0]?.form).toBe("finhakket");
  });

  it("nedre verdi i et intervall round-tripper, og mangler for vanlige linjer (#616)", () => {
    const recipe = buildRecipe();
    const [line] = recipe.ingredients;
    const restore = (ingredients: Recipe["ingredients"]) =>
      fromRecipeRow(toRecipeRow(recipe), ingredients.map(toRecipeIngredientRow), SOURCE)
        .ingredients[0]?.displayQuantityMin;
    expect(restore([{ ...line!, displayQuantityMin: 1 }])).toBe(1);
    expect(restore([line!])).toBeUndefined();
  });

  it("external_id round-tripper (ADR 0144): satt bevares, utelatt blir NULL", () => {
    const withExternal = Recipe.parse({ ...buildRecipe(), externalId: "recipe-demo-rett" });
    const row = toRecipeRow(withExternal);
    expect(row.external_id).toBe("recipe-demo-rett");
    const restored = fromRecipeRow(
      row,
      withExternal.ingredients.map(toRecipeIngredientRow),
      SOURCE,
    );
    expect(restored.externalId).toBe("recipe-demo-rett");

    // Uten externalId: kolonnen blir NULL, og round-trip gir undefined igjen.
    const withoutExternal = toRecipeRow(buildRecipe());
    expect(withoutExternal.external_id).toBeNull();
    expect(
      fromRecipeRow(withoutExternal, buildRecipe().ingredients.map(toRecipeIngredientRow), SOURCE)
        .externalId,
    ).toBeUndefined();
  });

  it("tomme/utelatte visningsfelter round-tripper trygt (NULL strukturerte steg)", () => {
    const recipe = Recipe.parse({
      ...buildRecipe(),
      totalTimeMinutes: undefined,
      structuredSteps: undefined,
      equipment: [],
      preparationSteps: [],
      cookingSteps: [],
    });
    const row = toRecipeRow(recipe);
    expect(row.total_time_minutes).toBeNull();
    expect(row.structured_steps).toBeNull();
    const restored = fromRecipeRow(row, recipe.ingredients.map(toRecipeIngredientRow), SOURCE);
    expect(restored.totalTimeMinutes).toBeUndefined();
    expect(restored.structuredSteps).toBeUndefined();
    expect(restored.equipment).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { Ingredient, Recipe } from "@etisk-mat/domain";
import { buildGuidedSteps } from "./guidedSteps";

const TS = "2026-06-09T00:00:00.000Z";

function ingredient(id: string, name: string): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: name,
    slug: id,
    category: "annet",
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

const recipe = Recipe.parse({
  id: "recipe-test",
  title: "Testgryte",
  slug: "testgryte",
  servings: 2,
  ingredients: [
    {
      ingredientId: "ing-lok",
      displayQuantity: 100,
      displayUnit: "g",
      canonicalQuantity: 100,
      canonicalUnit: "g",
    },
    {
      ingredientId: "ing-vann",
      displayQuantity: 200,
      displayUnit: "ml",
      canonicalQuantity: 200,
      canonicalUnit: "ml",
      note: "lunkent",
    },
  ],
  steps: [
    "Sett ovnen på 225 °C varmluft.",
    "Hakk løken og legg i en skål.",
    "Stek løken på middels varme i 3 minutter.",
    "Sett formen i ovnen i 40 minutter.",
  ],
  source: { id: "src-test", sourceType: "manual_entry", title: "Test", retrievedAt: TS },
  isExampleData: true,
  createdAt: TS,
  updatedAt: TS,
});

const ingredientsById = new Map<string, Ingredient>([
  ["ing-lok", ingredient("ing-lok", "Løk")],
  ["ing-vann", ingredient("ing-vann", "Vann")],
]);

describe("buildGuidedSteps", () => {
  const steps = buildGuidedSteps({ recipe, ingredientsById });

  it("legger mise en place (gather_ingredients) først med alle ingredienslinjene", () => {
    const [first] = steps;
    if (first === undefined) throw new Error("forventet minst ett steg");
    expect(first.kind).toBe("gather_ingredients");
    expect(first.ingredientRefs.map((ref) => ref.recipeIngredientPosition)).toEqual([0, 1]);
    expect(first.text).toContain("Løk");
    expect(first.text).toContain("Vann");
  });

  it("telt delenhet (countedUnit) leses som «2 fedd», ikke «2 stk», i mise en place (ADR 0099)", () => {
    const cloveRecipe = Recipe.parse({
      id: "recipe-clove",
      title: "Hvitløkstest",
      slug: "hvitlokstest",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-hvitlok",
          displayQuantity: 2,
          displayUnit: "stk",
          countedUnit: "fedd",
          canonicalQuantity: 6,
          canonicalUnit: "g",
        },
      ],
      steps: ["Finhakk hvitløken."],
      source: { id: "src-test", sourceType: "manual_entry", title: "Test", retrievedAt: TS },
      isExampleData: true,
      createdAt: TS,
      updatedAt: TS,
    });
    const built = buildGuidedSteps({
      recipe: cloveRecipe,
      ingredientsById: new Map([["ing-hvitlok", ingredient("ing-hvitlok", "Hvitløk")]]),
    });
    const gather = built[0];
    if (gather === undefined) throw new Error("forventet gather-steg");
    expect(gather.text).toContain("2 fedd Hvitløk");
    expect(gather.text).not.toContain("2 stk");
  });

  it("viser hele intervallet i mise en place (#616)", () => {
    const [onion, ...rest] = recipe.ingredients;
    const [gather] = buildGuidedSteps({
      recipe: { ...recipe, ingredients: [{ ...onion!, displayQuantityMin: 50 }, ...rest] },
      ingredientsById: new Map([["ing-lok", ingredient("ing-lok", "Løk")]]),
    });
    expect(gather?.text).toContain("50–100 g Løk");
  });

  it("gir fortløpende order og ett steg per fremgangsmåte-linje + mise en place", () => {
    expect(steps).toHaveLength(recipe.steps.length + 1);
    expect(steps.map((step) => step.order)).toEqual([0, 1, 2, 3, 4]);
  });

  it("gjenkjenner timer fra «3 minutter» og «40 minutter»", () => {
    const stek = steps.find((step) => step.text.startsWith("Stek"));
    expect(stek?.timer?.durationSeconds).toBe(180);
    const ovn = steps.find((step) => step.text.startsWith("Sett formen"));
    expect(ovn?.timer?.durationSeconds).toBe(40 * 60);
  });

  it("klassifiserer steg-typer heuristisk", () => {
    const byText = (prefix: string) => steps.find((step) => step.text.startsWith(prefix))?.kind;
    expect(byText("Sett ovnen")).toBe("preheat");
    expect(byText("Hakk")).toBe("prep");
    expect(byText("Stek")).toBe("cook");
    expect(byText("Sett formen")).toBe("bake");
  });

  it("alle steg validerer mot RecipeStep-skjemaet (buildGuidedSteps kaster ikke)", () => {
    expect(() => buildGuidedSteps({ recipe, ingredientsById })).not.toThrow();
  });

  it("tolker norske desimal-varigheter riktig (1,5 time = 90 min, ikke 5 timer)", () => {
    const decimalRecipe = Recipe.parse({
      ...recipe,
      steps: ["La deigen heve i 1,5 time.", "La det stå i 0,5 time."],
    });
    const built = buildGuidedSteps({ recipe: decimalRecipe, ingredientsById });
    const heve = built.find((step) => step.text.includes("heve"));
    const sta = built.find((step) => step.text.includes("stå"));
    expect(heve?.timer?.durationSeconds).toBe(90 * 60);
    expect(sta?.timer?.durationSeconds).toBe(30 * 60);
  });

  it("viser uspesifiserte mengder (ADR 0054) uten mengde, og refererer dem uten mengdefelter", () => {
    const unspecifiedRecipe = Recipe.parse({
      ...recipe,
      ingredients: [
        ...recipe.ingredients,
        { ingredientId: "ing-basilikum", unspecifiedQuantity: true, note: "masse" },
      ],
    });
    const withName = new Map(ingredientsById);
    withName.set("ing-basilikum", ingredient("ing-basilikum", "Basilikum"));
    const built = buildGuidedSteps({ recipe: unspecifiedRecipe, ingredientsById: withName });
    const gather = built[0];
    if (gather === undefined) throw new Error("forventet minst ett steg");
    expect(gather.text).toContain("Basilikum (masse)");
    expect(gather.text).not.toContain("undefined");
    const ref = gather.ingredientRefs[2];
    expect(ref?.recipeIngredientPosition).toBe(2);
    expect(ref?.displayQuantity).toBeUndefined();
    expect(ref?.displayUnit).toBeUndefined();
  });
});

describe("buildGuidedSteps – fire seksjoner (utstyr + forberedelser + tilbereding)", () => {
  const structuredRecipe = Recipe.parse({
    ...recipe,
    equipment: ["Kjele", "Skjærebrett", "Kniv"],
    preparationSteps: ["Skyll løken godt.", "Hakk løken fint."],
    cookingSteps: ["Stek løken i 3 minutter.", "Kok opp og la trekke i 10 minutter."],
    // Flat `steps` finnes fortsatt (kanonisk), men skal ikke brukes når strukturerte finnes.
    steps: ["Denne flate linja skal IKKE dukke opp."],
  });
  const steps = buildGuidedSteps({ recipe: structuredRecipe, ingredientsById });

  it("legger utstyrs-steget (gather_equipment) rett etter ingredienssteget", () => {
    expect(steps[0]?.kind).toBe("gather_ingredients");
    expect(steps[1]?.kind).toBe("gather_equipment");
    expect(steps[1]?.equipment).toEqual(["Kjele", "Skjærebrett", "Kniv"]);
    expect(steps[1]?.text).toContain("Kjele");
  });

  it("bruker forberedelser før tilbereding og hopper over den flate steps-lista", () => {
    const texts = steps.map((step) => step.text);
    expect(texts.some((t) => t.includes("IKKE dukke opp"))).toBe(false);
    const prepIndex = texts.findIndex((t) => t.includes("Hakk løken fint"));
    const cookIndex = texts.findIndex((t) => t.includes("Kok opp"));
    expect(prepIndex).toBeGreaterThan(-1);
    expect(cookIndex).toBeGreaterThan(prepIndex);
  });

  it("gir fortløpende order: 2 gather + 2 forberedelser + 2 tilbereding = 6 steg", () => {
    expect(steps).toHaveLength(6);
    expect(steps.map((step) => step.order)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("gjenkjenner timere i tilberedings-seksjonen", () => {
    const trekk = steps.find((step) => step.text.includes("trekke"));
    expect(trekk?.timer?.durationSeconds).toBe(10 * 60);
  });

  it("utelater utstyrs-steget når oppskriften ikke lister utstyr", () => {
    const noEquipment = Recipe.parse({ ...structuredRecipe, equipment: [] });
    const built = buildGuidedSteps({ recipe: noEquipment, ingredientsById });
    expect(built.some((step) => step.kind === "gather_equipment")).toBe(false);
  });

  it("lar steg uten gjenkjent nøkkelord arve seksjonens fase (ADR 0104: prep/cook, ikke «note»)", () => {
    const neutral = Recipe.parse({
      ...structuredRecipe,
      preparationSteps: ["Klargjør arbeidsbenken."], // ingen detectKind-nøkkelord ⇒ ellers «note»
      cookingSteps: ["Følg med underveis."], // ingen nøkkelord ⇒ skal arve «cook»
    });
    const built = buildGuidedSteps({ recipe: neutral, ingredientsById });
    // Uten arvet fase ville begge blitt «note» og en fase-gruppert visning lagt dem i Tilbereding.
    expect(built.find((step) => step.text === "Klargjør arbeidsbenken.")?.kind).toBe("prep");
    expect(built.find((step) => step.text === "Følg med underveis.")?.kind).toBe("cook");
  });
});

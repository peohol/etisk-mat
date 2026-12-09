import { describe, expect, it } from "vitest";
import {
  classifyRecipeEdit,
  recipeEditFeedback,
  RecipeEdit,
  RecipeEditChange,
  type RecipeEditChange as RecipeEditChangeType,
  type RecipeEditContext,
} from "./recipeEdit";

/** En kontekst der alt er «kjent og oppløsbart» med mindre testen overstyrer enkeltpredikater. */
function context(overrides: Partial<RecipeEditContext> = {}): RecipeEditContext {
  return {
    isKnownIngredient: () => true,
    isUnitUsable: () => true,
    lineIngredientId: (pos) => `ing-line-${pos}`,
    isLineUsedInStep: () => false,
    ...overrides,
  };
}

describe("RecipeEditChange-skjema", () => {
  it("godtar en gyldig set_quantity-endring", () => {
    const change: RecipeEditChangeType = {
      type: "set_quantity",
      linePosition: 0,
      displayQuantity: 2,
      displayUnit: "ss",
    };
    expect(RecipeEditChange.parse(change)).toEqual(change);
  });

  it("avviser ukjent endringstype", () => {
    expect(() => RecipeEditChange.parse({ type: "tøys", linePosition: 0 })).toThrow();
  });

  it("avviser negativ linjeposisjon", () => {
    expect(() => RecipeEditChange.parse({ type: "remove_ingredient", linePosition: -1 })).toThrow();
  });

  it("godtar countedUnit sammen med stk (ADR 0099)", () => {
    const change: RecipeEditChangeType = {
      type: "set_quantity",
      linePosition: 0,
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
    };
    expect(RecipeEditChange.parse(change)).toEqual(change);
  });

  it("avviser countedUnit med en ikke-stk enhet på set_quantity (ADR 0099)", () => {
    expect(() =>
      RecipeEditChange.parse({
        type: "set_quantity",
        linePosition: 0,
        displayQuantity: 6,
        displayUnit: "g",
        countedUnit: "fedd",
      }),
    ).toThrow();
  });

  it("avviser countedUnit med en ikke-stk enhet på add_ingredient (ADR 0099)", () => {
    expect(() =>
      RecipeEditChange.parse({
        type: "add_ingredient",
        ingredientId: "ing-hvitlok",
        displayQuantity: 6,
        displayUnit: "g",
        countedUnit: "fedd",
      }),
    ).toThrow();
  });

  it("RecipeEdit samler recipeId + endringer", () => {
    const edit = RecipeEdit.parse({
      recipeId: "recipe-x",
      changes: [{ type: "remove_equipment", name: "visp" }],
    });
    expect(edit.changes).toHaveLength(1);
  });
});

describe("classifyRecipeEdit – umiddelbart spor", () => {
  it("mengdeendring med oppløsbar enhet er umiddelbar", () => {
    const result = classifyRecipeEdit(
      [{ type: "set_quantity", linePosition: 0, displayQuantity: 3, displayUnit: "ss" }],
      context(),
    );
    expect(result.mode).toBe("immediate");
    expect(result.changes[0]?.reason).toBe("set_quantity_deterministic");
  });

  it("sletting av en ingrediens som IKKE brukes i et steg er umiddelbar", () => {
    const result = classifyRecipeEdit([{ type: "remove_ingredient", linePosition: 1 }], context());
    expect(result.mode).toBe("immediate");
    expect(result.changes[0]?.reason).toBe("remove_ingredient_deterministic");
  });

  it("tillegg av en ingrediens som finnes i databasen er umiddelbar", () => {
    const result = classifyRecipeEdit(
      [
        {
          type: "add_ingredient",
          ingredientId: "ing-mvt-lok",
          displayQuantity: 100,
          displayUnit: "g",
        },
      ],
      context(),
    );
    expect(result.mode).toBe("immediate");
    expect(result.changes[0]?.reason).toBe("add_known_ingredient_deterministic");
  });

  it("flere umiddelbare endringer holder hele settet umiddelbart", () => {
    const changes: RecipeEditChangeType[] = [
      { type: "set_quantity", linePosition: 0, displayQuantity: 3, displayUnit: "ss" },
      { type: "remove_ingredient", linePosition: 2 },
    ];
    const result = classifyRecipeEdit(changes, context());
    expect(result.mode).toBe("immediate");
    expect(result.agentCount).toBe(0);
    expect(result.immediateCount).toBe(2);
  });

  it("tomt sett er umiddelbart", () => {
    const result = classifyRecipeEdit([], context());
    expect(result.mode).toBe("immediate");
    expect(result.changes).toHaveLength(0);
  });
});

describe("classifyRecipeEdit – agent-spor", () => {
  it("ny ingrediens utenfor databasen krever agent", () => {
    const result = classifyRecipeEdit(
      [
        {
          type: "add_ingredient",
          ingredientId: "ing-ukjent",
          displayQuantity: 1,
          displayUnit: "stk",
        },
      ],
      context({ isKnownIngredient: () => false }),
    );
    expect(result.mode).toBe("agent");
    expect(result.changes[0]?.reason).toBe("new_ingredient_needs_import");
  });

  it("fritekst ny ingrediens (add_new_ingredient) krever alltid agent", () => {
    const result = classifyRecipeEdit(
      [{ type: "add_new_ingredient", name: "sitrongress", displayQuantity: 2, displayUnit: "stk" }],
      context({ isKnownIngredient: () => true }), // selv om predikatet sier «kjent», er fritekst alltid agent
    );
    expect(result.mode).toBe("agent");
    expect(result.changes[0]?.reason).toBe("new_ingredient_needs_import");
  });

  it("enhet uten omregningsdata krever agent (også på set_quantity)", () => {
    const result = classifyRecipeEdit(
      [{ type: "set_quantity", linePosition: 0, displayQuantity: 1, displayUnit: "ml" }],
      context({ isUnitUsable: () => false }),
    );
    expect(result.mode).toBe("agent");
    expect(result.changes[0]?.reason).toBe("unit_needs_conversion_data");
  });

  it("sletting av en ingrediens som BRUKES i et steg krever agent", () => {
    const result = classifyRecipeEdit(
      [{ type: "remove_ingredient", linePosition: 0 }],
      context({ isLineUsedInStep: () => true }),
    );
    expect(result.mode).toBe("agent");
    expect(result.changes[0]?.reason).toBe("removed_ingredient_used_in_step");
  });

  it("utstyrsendring krever agent", () => {
    const add = classifyRecipeEdit([{ type: "add_equipment", name: "stekepanne" }], context());
    const remove = classifyRecipeEdit([{ type: "remove_equipment", name: "visp" }], context());
    expect(add.mode).toBe("agent");
    expect(remove.mode).toBe("agent");
    expect(add.changes[0]?.reason).toBe("equipment_change_needs_review");
  });

  it("endret stegtekst krever agent", () => {
    const result = classifyRecipeEdit(
      [{ type: "edit_steps", steps: ["Stek løken.", "Tilsett tomat."] }],
      context(),
    );
    expect(result.mode).toBe("agent");
    expect(result.changes[0]?.reason).toBe("step_text_needs_review");
  });

  it("ÉN agent-endring blant flere umiddelbare drar hele settet til agent", () => {
    const changes: RecipeEditChangeType[] = [
      { type: "set_quantity", linePosition: 0, displayQuantity: 3, displayUnit: "ss" },
      { type: "edit_steps", steps: ["Stek løken."] },
    ];
    const result = classifyRecipeEdit(changes, context());
    expect(result.mode).toBe("agent");
    expect(result.agentCount).toBe(1);
    expect(result.immediateCount).toBe(1);
  });
});

describe("recipeEditFeedback – repo-eiers ordlyd", () => {
  it("umiddelbar gir «Oppdater oppskriften nå»", () => {
    const fb = recipeEditFeedback(classifyRecipeEdit([], context()));
    expect(fb.feedback).toBe("Endringene kan utføres umiddelbart.");
    expect(fb.buttonLabel).toBe("Oppdater oppskriften nå");
  });

  it("agent gir «Overlat til agentene nå»", () => {
    const fb = recipeEditFeedback(
      classifyRecipeEdit([{ type: "edit_steps", steps: ["Stek."] }], context()),
    );
    expect(fb.feedback).toBe("Endringene krever agentgjennomgang.");
    expect(fb.buttonLabel).toBe("Overlat til agentene nå");
  });
});

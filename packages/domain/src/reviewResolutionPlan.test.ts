import { describe, expect, it } from "vitest";
import { Recipe, type RecipeIngredient } from "./recipe";
import {
  bindPayloadToLine,
  matchChoicePayload,
  pendingReviewIssues,
  ReviewIssue,
  ReviewResolution,
  trackIssueLines,
  type ReviewResolutionAction,
} from "./reviewIssue";
import {
  detectEquipmentReviewIssues,
  detectMissingServingsReviewIssues,
  detectRecipeShapeReviewIssues,
} from "./reviewIssueDetection";
import { withServingsOrigin } from "./recipeServings";
import { isRequeueDrivenAction, planReviewResolutions } from "./reviewResolutionPlan";

const TS = "2026-06-25T00:00:00.000Z";
const NOW = "2026-06-26T12:00:00.000Z";

function makeRecipe(ingredients: RecipeIngredient[]): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Testrett",
    slug: "testrett",
    servings: 2,
    ingredients,
    equipment: ["Kjele"],
    steps: ["Kok alt."],
    source: {
      id: "srcmeta-test",
      sourceRecordId: "src-test",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: TS,
    },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

function line(partial: Partial<RecipeIngredient> & { ingredientId: string }): RecipeIngredient {
  return { optional: false, ...partial } as RecipeIngredient;
}

const grams = (ingredientId: string, quantity: number) =>
  line({
    ingredientId,
    displayQuantity: quantity,
    displayUnit: "g",
    canonicalQuantity: quantity,
    canonicalUnit: "g",
  });

function resolution(
  issueId: string,
  action: ReviewResolutionAction,
  extra: Record<string, unknown> = {},
): ReviewResolution {
  return ReviewResolution.parse({
    id: `res-${issueId}`,
    issueId,
    action,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });
}

/**
 * Et åpent formbasert issue konstruert DIREKTE. `optional_ingredient`/`quantity_in_note` genereres
 * ikke lenger av detektoren (ADR 0173), men resolusjonslaget håndterer dem fortsatt for eldre,
 * committede artefakter – disse testene dekker nettopp den håndteringen.
 */
function shapeIssue(
  kind: "optional_ingredient" | "quantity_in_note" | "ill_defined_quantity",
  linePosition: number,
  ingredientId: string,
): ReviewIssue {
  return ReviewIssue.parse({
    id: `issue-cand-1-${kind}-line${linePosition}`,
    kind,
    severity: "blocker",
    subjectType: "recipe_line",
    candidateId: "cand-1",
    ingredientId,
    linePosition,
    explanation: "Formbasert issue (testkonstruert).",
    detectedAt: TS,
  });
}

/** Et åpent `uncertain_ingredient_match`-issue på en gitt linje (ingen detektor finnes ennå). */
function uncertainMatchIssue(linePosition: number, ingredientId: string): ReviewIssue {
  return ReviewIssue.parse({
    id: `issue-cand-1-uncertain-${linePosition}`,
    kind: "uncertain_ingredient_match",
    severity: "warning",
    subjectType: "recipe_line",
    candidateId: "cand-1",
    ingredientId,
    linePosition,
    explanation: "Usikker match mot kanonisk ingrediens.",
    detectedAt: TS,
  });
}

describe("planReviewResolutions", () => {
  it("accept_unspecified avvises når kilden oppgir mengden, men set_quantity går (#609)", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-mvt-solsikkeolje",
        unspecifiedQuantity: true,
        sourceLines: ["½ cup vegetable oil for frying"],
      }),
    ]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const accept = planReviewResolutions(
      recipe,
      [issue!],
      [resolution(issue!.id, "accept_unspecified")],
      NOW,
    );
    expect(accept.outcomes[0]).toMatchObject({ applied: false });
    expect(accept.outcomes[0]?.reason).toContain("½ cup vegetable oil for frying");
    const set = planReviewResolutions(
      recipe,
      [issue!],
      [
        resolution(issue!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 118, displayUnit: "ml" },
        }),
      ],
      NOW,
    );
    expect(set.outcomes[0]?.applied).toBe(true);
    expect(detectRecipeShapeReviewIssues("cand-1", set.recipe.ingredients, TS)).toEqual([]);
  });

  it("en standardporsjon får notatet som viser leseren at den er et anslag (#770)", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-pitabrod",
        unspecifiedQuantity: true,
        note: "til servering",
        sourceLines: ["Pita bread"],
      }),
    ]);
    const issue = shapeIssue("ill_defined_quantity", 0, "ing-pitabrod");
    const quantity = { displayQuantity: 75 * recipe.servings, displayUnit: "g" };
    const plan = (structuredPayload: Record<string, unknown>) =>
      planReviewResolutions(
        recipe,
        [issue],
        [resolution(issue.id, "set_quantity", { structuredPayload })],
        NOW,
      ).recipe.ingredients[0];
    expect(plan({ ...quantity, gramPerServing: 75 })).toMatchObject({
      ...quantity,
      gramPerServing: 75,
      note: "anslått mengde (kilden oppgir ingen), én vanlig porsjon per person; til servering",
    });
    expect(plan(quantity)).toMatchObject({ note: "til servering" });
  });

  it("set_quantity setter enheten på en stk-linje som mangler den, men bytter den aldri (ADR 0184)", () => {
    const loaf = line({
      ingredientId: "ing-mvt-loff",
      displayQuantity: 1,
      displayUnit: "stk",
      sourceLines: ["1 loaf of Italian or French bread"],
    });
    const plan = (existing: RecipeIngredient) => {
      const issue = shapeIssue("ill_defined_quantity", 0, existing.ingredientId);
      const structuredPayload = {
        displayQuantity: 1,
        displayUnit: "stk",
        canonicalQuantity: 250,
        canonicalUnit: "g",
        countedUnit: "brød",
      };
      const decided = [resolution(issue.id, "set_quantity", { structuredPayload })];
      return planReviewResolutions(makeRecipe([existing]), [issue], decided, NOW).recipe
        .ingredients[0];
    };
    expect(plan(loaf)).toMatchObject({ countedUnit: "brød", canonicalQuantity: 250 });
    expect(plan({ ...loaf, countedUnit: "skive" })).toMatchObject({ countedUnit: "skive" });
  });

  it("set_quantity krever høyeste verdi når kilden oppgir et intervall (#616)", () => {
    const source = "2–3 slices of bread, buttered";
    const recipe = makeRecipe([
      line({ ingredientId: "ing-brod", unspecifiedQuantity: true, sourceLines: [source] }),
    ]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const set = (displayQuantity: number) =>
      planReviewResolutions(
        recipe,
        [issue!],
        [
          resolution(issue!.id, "set_quantity", {
            structuredPayload: { displayQuantity, displayUnit: "stk" },
          }),
        ],
        NOW,
      );
    for (const wrong of [2, 2.5, 4]) {
      expect(set(wrong).outcomes[0]).toMatchObject({ applied: false });
      expect(set(wrong).outcomes[0]?.reason).toContain("høyeste verdi: 3 stk");
    }
    expect(set(3).recipe.ingredients[0]).toMatchObject({
      displayQuantity: 3,
      displayQuantityMin: 2,
    });

    // Smøret deler kildelinjen med brødet, som alt har høyeste verdi, og kan få sin egen mengde.
    const shared = makeRecipe([
      set(3).recipe.ingredients[0]!,
      line({ ingredientId: "ing-smor", unspecifiedQuantity: true, sourceLines: [source] }),
    ]);
    const butterIssue = detectRecipeShapeReviewIssues("cand-1", shared.ingredients, TS).find(
      (found) => found.linePosition === 1,
    );
    const butter = planReviewResolutions(
      shared,
      [butterIssue!],
      [
        resolution(butterIssue!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 10, displayUnit: "g" },
        }),
      ],
      NOW,
    );
    expect(butter.outcomes[0]).toMatchObject({ applied: true });
    expect(butter.recipe.ingredients[1]?.displayQuantityMin).toBeUndefined();
  });

  it("accept_unspecified godtar en linje uten mengde, og den flagges ikke igjen (ADR 0184)", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(
      recipe,
      [issue!],
      [resolution(issue!.id, "accept_unspecified", { structuredPayload: { note: "etter smak" } })],
      NOW,
    );
    const updated = plan.recipe.ingredients[0]!;
    expect(updated).toMatchObject({
      unspecifiedQuantity: true,
      unspecifiedAccepted: true,
      note: "etter smak",
    });
    expect(updated.displayQuantity).toBeUndefined();
    expect(plan.resolvedIssueIds).toEqual([issue!.id]);
    expect(plan.requeue).toBe(true);
    expect(detectRecipeShapeReviewIssues("cand-1", plan.recipe.ingredients, TS)).toEqual([]);

    // Fritekst i notatet godtas ikke, og en ny mengde fjerner markøren.
    const freeText = planReviewResolutions(
      recipe,
      [issue!],
      [resolution(issue!.id, "accept_unspecified", { structuredPayload: { note: "en klype" } })],
      NOW,
    );
    expect(freeText.outcomes[0]?.applied).toBe(false);
    const quantity = planReviewResolutions(
      plan.recipe,
      [issue!],
      [
        resolution(issue!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 2, displayUnit: "g" },
        }),
      ],
      NOW,
    );
    expect(quantity.recipe.ingredients[0]?.unspecifiedAccepted).toBeUndefined();

    // Et eksisterende notat overskrives ikke; den faste formuleringen settes foran.
    const chopped = makeRecipe([
      line({ ingredientId: "ing-persille", unspecifiedQuantity: true, note: "finhakket" }),
    ]);
    const [choppedIssue] = detectRecipeShapeReviewIssues("cand-1", chopped.ingredients, TS);
    const kept = planReviewResolutions(
      chopped,
      [choppedIssue!],
      [
        resolution(choppedIssue!.id, "accept_unspecified", {
          structuredPayload: { note: "til pynt" },
        }),
      ],
      NOW,
    );
    expect(kept.recipe.ingredients[0]).toMatchObject({
      note: "til pynt, finhakket",
      unspecifiedAccepted: true,
    });

    // Valgfritt krydder med alternativ i notatet (caprese): er fortsatt valgfritt, og alternativet beholdes.
    const herbs = makeRecipe([
      line({
        ingredientId: "ing-italiensk-krydder",
        unspecifiedQuantity: true,
        optional: true,
        note: "eller oregano og pepper",
      }),
    ]);
    const herbIssues = detectRecipeShapeReviewIssues("cand-1", herbs.ingredients, TS);
    const herbIssue = herbIssues.find((item) => item.kind === "ill_defined_quantity");
    const accepted = planReviewResolutions(
      herbs,
      herbIssues,
      [
        resolution(herbIssue!.id, "accept_unspecified", {
          structuredPayload: { note: "etter smak" },
        }),
      ],
      NOW,
    );
    expect(accepted.recipe.ingredients[0]).toMatchObject({
      note: "etter smak, eller oregano og pepper",
      optional: true,
      unspecifiedAccepted: true,
    });
    expect(detectRecipeShapeReviewIssues("cand-1", accepted.recipe.ingredients, TS)).toEqual([]);
    expect(() =>
      makeRecipe([
        line({
          ingredientId: "ing-salt",
          unspecifiedAccepted: true,
          displayQuantity: 1,
          displayUnit: "g",
          canonicalQuantity: 1,
          canonicalUnit: "g",
        }),
      ]),
    ).toThrow();
  });

  it("set_quantity gir uspesifisert linje en strukturert mengde + deterministisk kanonisk", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(
      recipe,
      [issue!],
      [
        resolution(issue!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 4, displayUnit: "g" },
        }),
      ],
      NOW,
    );

    const updated = plan.recipe.ingredients[0]!;
    expect(updated.unspecifiedQuantity).toBeUndefined();
    expect(updated.displayQuantity).toBe(4);
    expect(updated.displayUnit).toBe("g");
    expect(updated.canonicalQuantity).toBe(4);
    expect(updated.canonicalUnit).toBe("g");
    expect(plan.resolvedIssueIds).toEqual([issue!.id]);
    expect(plan.recipe.updatedAt).toBe(NOW);
    expect(plan.outcomes[0]?.applied).toBe(true);
    // En ny mengde endrer massen ⇒ retten må re-skåres (ADR 0164) – særlig for mal-uten-mengder-ruten
    // der kandidaten ennå ikke har noen skårer.
    expect(plan.requeue).toBe(true);
  });

  it("set_quantity fjerner mengde-i-notat og rydder notatet", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-tomat",
        displayQuantity: 1,
        displayUnit: "stk",
        note: "ca. 2 kopper",
      }),
    ]);
    const issue = shapeIssue("quantity_in_note", 0, "ing-tomat");
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "set_quantity", {
          structuredPayload: { displayQuantity: 200, displayUnit: "g" },
        }),
      ],
      NOW,
    );
    const updated = plan.recipe.ingredients[0]!;
    expect(updated.note).toBeUndefined();
    expect(updated.displayQuantity).toBe(200);
    expect(updated.canonicalQuantity).toBe(200);
  });

  it("set_quantity med ugyldig payload hoppes over uten å røre oppskriften", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(
      recipe,
      [issue!],
      [
        resolution(issue!.id, "set_quantity", {
          structuredPayload: { displayQuantity: -3, displayUnit: "g" },
        }),
      ],
      NOW,
    );
    expect(plan.recipe).toBe(recipe); // uendret referanse
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("set_quantity krever");
  });

  it("remove fjerner en valgfri linje og skifter ikke de andre", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-mel",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      }),
      line({ ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", optional: true }),
    ]);
    const optionalIssue = shapeIssue("optional_ingredient", 1, "ing-lok");
    const plan = planReviewResolutions(
      recipe,
      [optionalIssue],
      [resolution(optionalIssue.id, "remove")],
      NOW,
    );

    expect(plan.recipe.ingredients).toHaveLength(1);
    expect(plan.recipe.ingredients[0]?.ingredientId).toBe("ing-mel");
    expect(plan.resolvedIssueIds).toEqual([optionalIssue.id]);
  });

  it("dropper stale structuredSteps når en linje fjernes (posisjonene forskyves, ADR 0104)", () => {
    const base = makeRecipe([
      line({
        ingredientId: "ing-mel",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      }),
      line({ ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", optional: true }),
    ]);
    const recipe = Recipe.parse({
      ...base,
      structuredSteps: [
        {
          id: "s-0",
          order: 0,
          kind: "cook",
          text: "Bruk mel og løk.",
          ingredientRefs: [{ recipeIngredientPosition: 0 }, { recipeIngredientPosition: 1 }],
        },
      ],
    });
    expect(recipe.structuredSteps).toHaveLength(1);
    const optionalIssue = shapeIssue("optional_ingredient", 1, "ing-lok");
    const plan = planReviewResolutions(
      recipe,
      [optionalIssue],
      [resolution(optionalIssue.id, "remove")],
      NOW,
    );

    expect(plan.recipe.ingredients).toHaveLength(1);
    // Stegene refererte posisjon 0 og 1; etter fjerning er refsene stale → droppet (fallback utledes).
    expect(plan.recipe.structuredSteps).toBeUndefined();
  });

  it("beholder structuredSteps ved en endring som IKKE forskyver posisjoner (set_quantity)", () => {
    const base = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const recipe = Recipe.parse({
      ...base,
      structuredSteps: [
        {
          id: "s-0",
          order: 0,
          kind: "cook",
          text: "Salt.",
          ingredientRefs: [{ recipeIngredientPosition: 0 }],
        },
      ],
    });
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(
      recipe,
      [issue!],
      [
        resolution(issue!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 4, displayUnit: "g" },
        }),
      ],
      NOW,
    );

    expect(plan.recipe.structuredSteps).toHaveLength(1);
  });

  it("remove som ville tømt oppskriften angres og rapporteres", () => {
    const recipe = makeRecipe([
      line({ ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", optional: true }),
    ]);
    const issue = shapeIssue("optional_ingredient", 0, "ing-lok");
    const plan = planReviewResolutions(recipe, [issue], [resolution(issue.id, "remove")], NOW);

    expect(plan.recipe.ingredients).toHaveLength(1);
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("Kan ikke fjerne alle");
  });

  it("remove på et unused_equipment-issue fjerner utstyret fra lista (men ikke ingrediensene)", () => {
    const base = makeRecipe([
      line({
        ingredientId: "ing-mel",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      }),
    ]);
    // Ikke-implisitt utstyr som verken nevnes eller impliseres av stegene ⇒ unused_equipment.
    // «Vaffeljern» har ingen dekning i «Kok alt.» (kjele er derimot IMPLISERT av «kok», ADR 0154, og
    // flagges ikke; implisitt standardredskap flagges nå aldri som ubrukt – repo-eier-presisering).
    const recipe = Recipe.parse({ ...base, equipment: ["Kjele", "Vaffeljern"] });
    const issues = detectEquipmentReviewIssues("cand-1", recipe.equipment, recipe.steps, TS);
    expect(issues.find((i) => i.equipmentName === "Kjele")).toBeUndefined();
    const panneIssue = issues.find((i) => i.equipmentName === "Vaffeljern")!;
    expect(panneIssue.kind).toBe("unused_equipment");
    const plan = planReviewResolutions(recipe, issues, [resolution(panneIssue.id, "remove")], NOW);

    expect(plan.recipe.equipment).toEqual(["Kjele"]);
    expect(plan.recipe.ingredients).toHaveLength(1);
    expect(plan.recipe.updatedAt).toBe(NOW);
    expect(plan.resolvedIssueIds).toEqual([panneIssue.id]);
    expect(plan.outcomes[0]?.applied).toBe(true);
  });

  it("equipment-remove invaliderer structuredSteps (steg-utstyr kan ellers vise det fjernede)", () => {
    const base = makeRecipe([
      line({
        ingredientId: "ing-salt",
        displayQuantity: 4,
        displayUnit: "g",
        canonicalQuantity: 4,
        canonicalUnit: "g",
      }),
    ]);
    const recipe = Recipe.parse({
      ...base,
      // «Vaffeljern» (ikke-implisitt) impliseres ikke av «Kok alt.» ⇒ unused. (Implisitt redskap som
      // rivjern flagges nå aldri – repo-eier-presisering –, så vi bruker et ekte spesialutstyr her.)
      equipment: ["Vaffeljern"],
      structuredSteps: [
        // gather_equipment-steget + per-steg `equipment` ville ellers fortsatt vist «Vaffeljern».
        {
          id: "s-eq",
          order: 0,
          kind: "gather_equipment",
          text: "Finn utstyr: Vaffeljern.",
          equipment: ["Vaffeljern"],
        },
        {
          id: "s-0",
          order: 1,
          kind: "cook",
          text: "Salt.",
          ingredientRefs: [{ recipeIngredientPosition: 0 }],
          equipment: ["Vaffeljern"],
        },
      ],
    });
    const issues = detectEquipmentReviewIssues("cand-1", recipe.equipment, recipe.steps, TS);
    const plan = planReviewResolutions(recipe, issues, [resolution(issues[0]!.id, "remove")], NOW);

    expect(plan.recipe.equipment).toEqual([]);
    expect(plan.recipe.structuredSteps).toBeUndefined();
  });

  it("remove på et equipment-issue der utstyret ikke finnes hoppes over", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const staleIssue = ReviewIssue.parse({
      id: "issue-stale-equip",
      kind: "unused_equipment",
      severity: "warning",
      subjectType: "equipment",
      candidateId: "cand-1",
      equipmentName: "Vaffeljern", // ikke i recipe.equipment (= ["Kjele"])
      explanation: "x",
      detectedAt: TS,
    });
    const plan = planReviewResolutions(
      recipe,
      [staleIssue],
      [resolution(staleIssue.id, "remove")],
      NOW,
    );

    expect(plan.recipe).toBe(recipe); // uendret referanse
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("equipment-issue");
  });

  it("remove husker hva som er tatt ut, men ikke når ingrediensen står igjen på en annen linje", () => {
    const unspecified = (ingredientId: string) => line({ ingredientId, unspecifiedQuantity: true });
    const recipe = makeRecipe([
      line({ ingredientId: "ing-paprika", displayQuantity: 1, displayUnit: "stk" }),
      unspecified("ing-oliven"),
      unspecified("ing-paprika"),
    ]);
    const issues = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(
      recipe,
      issues,
      issues.map((issue) => resolution(issue.id, "remove")),
      NOW,
    );
    expect(plan.recipe.ingredients.map((item) => item.ingredientId)).toEqual(["ing-paprika"]);
    expect(plan.recipe.removedIngredientIds).toEqual(["ing-oliven"]);
  });

  it("dismiss markerer issuet dismissed uten å endre oppskriften", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(recipe, [issue!], [resolution(issue!.id, "dismiss")], NOW);

    expect(plan.recipe).toBe(recipe);
    expect(plan.dismissedIssueIds).toEqual([issue!.id]);
    expect(plan.resolvedIssueIds).toEqual([]);
  });

  it("requeue setter flagget og løser issuet", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(recipe, [issue!], [resolution(issue!.id, "requeue")], NOW);
    expect(plan.requeue).toBe(true);
    expect(plan.resolvedIssueIds).toEqual([issue!.id]);
  });

  // ── Fail-closed på ikke-re-inntakbare kandidater (ADR 0170, Codex PR #500) ──

  it("isRequeueDrivenAction skiller requeue-drevne handlinger fra de andre", () => {
    for (const action of [
      "requeue",
      "set_quantity",
      "choose_match",
      "enter_data",
      "borrow_data",
      "link_subrecipe",
    ] as const) {
      expect(isRequeueDrivenAction(action)).toBe(true);
    }
    for (const action of ["dismiss", "remove", "edit_steps", "incorporate_subrecipe"] as const) {
      expect(isRequeueDrivenAction(action)).toBe(false);
    }
  });

  it("canRequeue=false holder requeue igjen: issuet forblir uløst og flagget settes ikke", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(recipe, [issue!], [resolution(issue!.id, "requeue")], NOW, {
      canRequeue: false,
    });
    expect(plan.requeue).toBe(false);
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("fail-closed");
    expect(plan.recipe).toBe(recipe); // uendret referanse
  });

  it("canRequeue=false holder set_quantity igjen uten å røre oppskriften", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(
      recipe,
      [issue!],
      [
        resolution(issue!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 4, displayUnit: "g" },
        }),
      ],
      NOW,
      { canRequeue: false },
    );
    expect(plan.recipe).toBe(recipe); // uendret referanse – ingen re-skåring forutsettes skrevet
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.requeue).toBe(false);
    expect(plan.outcomes[0]?.applied).toBe(false);
  });

  it("canRequeue=false holder enter_data igjen uten å bygge bevis", () => {
    const recipe = recipeWithStorfe();
    const issue = missingEnvironmentIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "enter_data", {
          freeText: "Klimaavtrykk 2,5 kg CO2e per kg (kilde X).",
          structuredPayload: {
            value: 2.5,
            valueUnit: "kg_co2e",
            valueBasis: "per_kg",
            sourceTitle: "Kilde X",
          },
        }),
      ],
      NOW,
      { canRequeue: false },
    );
    expect(plan.evidenceToWrite).toEqual([]);
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
  });

  it("canRequeue=false lar ikke-requeue-drevne handlinger (dismiss) gå som før", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-mel",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      }),
      line({ ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", optional: true }),
    ]);
    const optionalIssue = shapeIssue("optional_ingredient", 1, "ing-lok");
    const plan = planReviewResolutions(
      recipe,
      [optionalIssue],
      [resolution(optionalIssue.id, "dismiss")],
      NOW,
      {
        canRequeue: false,
      },
    );
    expect(plan.dismissedIssueIds).toEqual([optionalIssue.id]);
    expect(plan.outcomes[0]?.applied).toBe(true);
  });

  it("edit_steps erstatter den flate fremgangsmåten, nullstiller fase-feltene og dropper structuredSteps", () => {
    const base = makeRecipe([
      line({
        ingredientId: "ing-salt",
        displayQuantity: 4,
        displayUnit: "g",
        canonicalQuantity: 4,
        canonicalUnit: "g",
      }),
    ]);
    const recipe = Recipe.parse({
      ...base,
      preparationSteps: ["Hakk."],
      cookingSteps: ["Stek."],
      structuredSteps: [
        {
          id: "s-0",
          order: 0,
          kind: "cook",
          text: "Stek.",
          ingredientRefs: [{ recipeIngredientPosition: 0 }],
        },
      ],
    });
    const stepIssue = ReviewIssue.parse({
      id: "issue-cand-1-prep_cook_inconsistency-step0",
      kind: "prep_cook_inconsistency",
      severity: "warning",
      subjectType: "recipe_step",
      candidateId: "cand-1",
      stepOrder: 0,
      explanation: "x",
      detectedAt: TS,
    });
    const plan = planReviewResolutions(
      recipe,
      [stepIssue],
      [
        resolution(stepIssue.id, "edit_steps", {
          structuredPayload: { steps: ["Forbered alt.", "Kok i 10 min."] },
        }),
      ],
      NOW,
    );

    expect(plan.recipe.steps).toEqual(["Forbered alt.", "Kok i 10 min."]);
    expect(plan.recipe.preparationSteps).toEqual([]);
    expect(plan.recipe.cookingSteps).toEqual([]);
    expect(plan.recipe.structuredSteps).toBeUndefined();
    expect(plan.recipe.updatedAt).toBe(NOW);
    expect(plan.resolvedIssueIds).toEqual([stepIssue.id]);
    expect(plan.outcomes[0]?.applied).toBe(true);
  });

  it("edit_steps kan også erstatte utstyrslista (f.eks. for ubrukt utstyr)", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-salt",
        displayQuantity: 4,
        displayUnit: "g",
        canonicalQuantity: 4,
        canonicalUnit: "g",
      }),
    ]);
    const issue = ReviewIssue.parse({
      id: "issue-cand-1-unused_equipment-kjele",
      kind: "unused_equipment",
      severity: "warning",
      subjectType: "equipment",
      candidateId: "cand-1",
      equipmentName: "Kjele",
      explanation: "x",
      detectedAt: TS,
    });
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "edit_steps", {
          structuredPayload: { steps: ["Kok alt i kjelen."], equipment: ["Kjele"] },
        }),
      ],
      NOW,
    );

    expect(plan.recipe.steps).toEqual(["Kok alt i kjelen."]);
    expect(plan.recipe.equipment).toEqual(["Kjele"]);
    expect(plan.outcomes[0]?.applied).toBe(true);
  });

  it("edit_steps uten gyldig steps-liste hoppes over og lar oppskriften være uendret", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const issue = ReviewIssue.parse({
      id: "issue-cand-1-prep_cook_inconsistency-step0",
      kind: "prep_cook_inconsistency",
      severity: "warning",
      subjectType: "recipe_step",
      candidateId: "cand-1",
      stepOrder: 0,
      explanation: "x",
      detectedAt: TS,
    });
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [resolution(issue.id, "edit_steps", { structuredPayload: { steps: ["   "] } })],
      NOW,
    );

    expect(plan.recipe).toBe(recipe); // uendret referanse
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("ikke-tom steps-liste");
  });

  function missingEnvironmentIssue() {
    return ReviewIssue.parse({
      id: "issue-cand-1-missing_environment-line0",
      kind: "missing_environment",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      ingredientId: "ing-storfe",
      linePosition: 0,
      explanation: "x",
      detectedAt: TS,
    });
  }

  const recipeWithStorfe = () => makeRecipe([grams("ing-storfe", 100)]);

  it("enter_data bygger et kildebelagt bevis (cross-check matchet ⇒ ingen advarsel), uten å endre oppskriften", () => {
    const recipe = recipeWithStorfe();
    const issue = missingEnvironmentIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "enter_data", {
          freeText: "Klimaavtrykk 2,5 kg CO2e per kg (kilde X).",
          structuredPayload: {
            value: 2.5,
            valueUnit: "kg_co2e",
            valueBasis: "per_kg",
            sourceTitle: "Kilde X",
          },
        }),
      ],
      NOW,
    );

    expect(plan.evidenceToWrite).toHaveLength(1);
    const ev = plan.evidenceToWrite[0]!;
    expect(ev.id).toBe("ev-admin-ing-storfe-kg_co2e-per_kg");
    expect(ev.subjectId).toBe("ing-storfe");
    expect(ev.dimension).toBe("environment");
    expect(ev.value).toBe(2.5);
    expect(ev.source.sourceType).toBe("manual_entry");
    expect(plan.resolvedIssueIds).toEqual([issue.id]);
    expect(plan.outcomes[0]?.applied).toBe(true);
    expect(plan.outcomes[0]?.warning).toBeUndefined();
    expect(plan.recipe).toBe(recipe); // bevis endrer ikke oppskriften
    // Nytt bevis ⇒ re-skåring kreves før publisering (ellers publiseres skårer beregnet før beviset).
    expect(plan.requeue).toBe(true);
  });

  it("enter_data advarer (men anvender) når tallet ikke gjenfinnes i kildeutdraget (ADR 0101)", () => {
    const recipe = recipeWithStorfe();
    const issue = missingEnvironmentIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "enter_data", {
          freeText: "Klimaavtrykk 2,5 kg CO2e per kg.",
          structuredPayload: {
            value: 25,
            valueUnit: "kg_co2e",
            valueBasis: "per_kg",
            sourceTitle: "Kilde X",
          },
        }),
      ],
      NOW,
    );

    expect(plan.evidenceToWrite).toHaveLength(1);
    expect(plan.outcomes[0]?.applied).toBe(true);
    expect(plan.outcomes[0]?.warning).toContain("ikke gjenfunnet");
    expect(plan.evidenceToWrite[0]?.notes).toContain("ADVARSEL");
  });

  it("enter_data hoppes over når strukturerte felter mangler", () => {
    const recipe = recipeWithStorfe();
    const issue = missingEnvironmentIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "enter_data", {
          freeText: "noe",
          structuredPayload: { valueUnit: "kg_co2e" },
        }),
      ],
      NOW,
    );
    expect(plan.evidenceToWrite).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("value");
  });

  it("enter_data avviser ikke-http(s) kilde-URL", () => {
    const recipe = recipeWithStorfe();
    const issue = missingEnvironmentIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "enter_data", {
          freeText: "2,5 kg CO2e/kg",
          structuredPayload: {
            value: 2.5,
            valueUnit: "kg_co2e",
            valueBasis: "per_kg",
            sourceTitle: "X",
            sourceUrl: "javascript:alert(1)",
          },
        }),
      ],
      NOW,
    );
    expect(plan.evidenceToWrite).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("http(s)");
  });

  it("enter_data hoppes over når grunnlaget ikke er skårbart for enheten (wq_* krever absolute)", () => {
    const recipe = recipeWithStorfe();
    const issue = ReviewIssue.parse({
      id: "issue-cand-1-missing_welfare-line0",
      kind: "missing_welfare",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      ingredientId: "ing-storfe",
      linePosition: 0,
      explanation: "x",
      detectedAt: TS,
    });
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "enter_data", {
          freeText: "Velferd 60 (slakt).",
          structuredPayload: {
            value: 60,
            valueUnit: "wq_slaughter",
            valueBasis: "per_kg",
            sourceTitle: "X",
          },
        }),
      ],
      NOW,
    );
    expect(plan.evidenceToWrite).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("grunnlag");
  });

  function missingNutritionIssue() {
    return ReviewIssue.parse({
      id: "issue-cand-1-missing_nutrition-line0",
      kind: "missing_nutrition",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      ingredientId: "ing-bog",
      linePosition: 0,
      explanation: "x",
      detectedAt: TS,
    });
  }

  it("borrow_data ber om næringslån fra kilde-ingrediensen (freeText), løser issuet og ber om re-skåring", () => {
    const recipe = makeRecipe([grams("ing-bog", 100)]);
    const issue = missingNutritionIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [resolution(issue.id, "borrow_data", { freeText: "ing-storfe" })],
      NOW,
    );
    expect(plan.borrowNutritionRequests).toEqual([
      { targetIngredientId: "ing-bog", sourceIngredientId: "ing-storfe" },
    ]);
    expect(plan.resolvedIssueIds).toEqual([issue.id]);
    expect(plan.outcomes[0]?.applied).toBe(true);
    expect(plan.requeue).toBe(true);
  });

  it("borrow_data kan ikke låne fra ingrediensen selv", () => {
    const recipe = makeRecipe([grams("ing-bog", 100)]);
    const issue = missingNutritionIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [resolution(issue.id, "borrow_data", { freeText: "ing-bog" })],
      NOW,
    );
    expect(plan.borrowNutritionRequests).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("selv");
  });

  it("incorporate_subrecipe legger underoppskriften i innboks-lista med provenance, og løser issuet", () => {
    const recipe = recipeWithStorfe();
    const issue = ReviewIssue.parse({
      id: "issue-cand-1-composite_ingredient-line0",
      kind: "composite_ingredient",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      ingredientId: "ing-storfe",
      linePosition: 0,
      explanation: "x",
      context: { ingredientName: "Pesto" },
      detectedAt: TS,
    });
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "incorporate_subrecipe", {
          freeText: "Pesto\n100 g basilikum\n50 g parmesan",
        }),
      ],
      NOW,
    );

    expect(plan.subRecipeSubmissions).toHaveLength(1);
    const sub = plan.subRecipeSubmissions[0]!;
    expect(sub.rawText).toContain("basilikum");
    expect(sub.note).toContain("Pesto");
    expect(sub.note).toContain(recipe.id);
    expect(plan.resolvedIssueIds).toEqual([issue.id]);
    expect(plan.outcomes[0]?.applied).toBe(true);
    expect(plan.recipe).toBe(recipe); // foreldreretten endres ikke i dette steget (innfletting er senere)
  });

  it("incorporate_subrecipe hoppes over uten freeText", () => {
    const recipe = recipeWithStorfe();
    const issue = ReviewIssue.parse({
      id: "issue-cand-1-composite_ingredient-line0",
      kind: "composite_ingredient",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      ingredientId: "ing-storfe",
      linePosition: 0,
      explanation: "x",
      detectedAt: TS,
    });
    const plan = planReviewResolutions(recipe, [issue], [resolution(issue.id, "dismiss")], NOW);
    // dismiss-stien er triviell; her sjekker vi bare at subRecipeSubmissions er tom uten incorporate.
    expect(plan.subRecipeSubmissions).toEqual([]);
  });

  function compositeIssue() {
    return ReviewIssue.parse({
      id: "issue-cand-1-composite_ingredient-line0",
      kind: "composite_ingredient",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      ingredientId: "ing-storfe",
      linePosition: 0,
      explanation: "x",
      context: { ingredientName: "Pesto", matchedRecipeId: "recipe-pesto" },
      detectedAt: TS,
    });
  }

  it("link_subrecipe setter subRecipeId på linjen, ber om re-skåring og løser issuet (ADR 0121)", () => {
    const recipe = recipeWithStorfe();
    const issue = compositeIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "link_subrecipe", {
          structuredPayload: { subRecipeId: "recipe-pesto" },
        }),
      ],
      NOW,
    );
    expect(plan.outcomes[0]?.applied).toBe(true);
    expect(plan.recipe.ingredients[0]?.subRecipeId).toBe("recipe-pesto");
    // ingredientId beholdes som plassholder-/visningsidentitet (ADR 0120).
    expect(plan.recipe.ingredients[0]?.ingredientId).toBe("ing-storfe");
    expect(plan.requeue).toBe(true);
    expect(plan.resolvedIssueIds).toEqual([issue.id]);
  });

  it("link_subrecipe hoppes over uten subRecipeId i structuredPayload", () => {
    const recipe = recipeWithStorfe();
    const issue = compositeIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [resolution(issue.id, "link_subrecipe", { structuredPayload: { other: "x" } })],
      NOW,
    );
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("subRecipeId");
    expect(plan.recipe).toBe(recipe);
  });

  it("link_subrecipe avviser selvreferanse (oppskrift kan ikke være sin egen underoppskrift)", () => {
    const recipe = recipeWithStorfe();
    const issue = compositeIssue();
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [resolution(issue.id, "link_subrecipe", { structuredPayload: { subRecipeId: recipe.id } })],
      NOW,
    );
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("egen underoppskrift");
  });

  it("enter_data hoppes over på et issue uten ingredientId", () => {
    const recipe = recipeWithStorfe();
    const issue = ReviewIssue.parse({
      id: "issue-cand-1-x",
      kind: "missing_environment",
      severity: "warning",
      subjectType: "recipe_candidate",
      candidateId: "cand-1",
      explanation: "x",
      detectedAt: TS,
    });
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "enter_data", {
          freeText: "2,5",
          structuredPayload: {
            value: 2.5,
            valueUnit: "kg_co2e",
            valueBasis: "per_kg",
            sourceTitle: "X",
          },
        }),
      ],
      NOW,
    );
    expect(plan.evidenceToWrite).toEqual([]);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("ingredientId");
  });

  it("choose_match re-nøkler linjens ingrediens til den valgte, løser issuet og ber om re-skåring", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-uklar",
        displayQuantity: 2,
        displayUnit: "stk",
        note: "finhakket",
      }),
    ]);
    const issue = uncertainMatchIssue(0, "ing-uklar");
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "choose_match", {
          structuredPayload: { matchedIngredientId: "ing-mvt-lok" },
        }),
      ],
      NOW,
    );
    const updated = plan.recipe.ingredients[0]!;
    expect(updated.ingredientId).toBe("ing-mvt-lok");
    // Mengde/note/valgfri-felt beholdes uendret – kun ingredientId byttes.
    expect(updated.displayQuantity).toBe(2);
    expect(updated.displayUnit).toBe("stk");
    expect(updated.note).toBe("finhakket");
    expect(plan.resolvedIssueIds).toEqual([issue.id]);
    expect(plan.requeue).toBe(true);
    expect(plan.recipe.updatedAt).toBe(NOW);
    expect(plan.outcomes[0]?.applied).toBe(true);
  });

  it("choose_match nullstiller stale stk-kanonisk-masse (ingrediens-avhengig) ved re-nøkling", () => {
    // En «1 stk»-linje med en kanonisk masse regnet for den FORRIGE ingrediensen (f.eks. hvitløk).
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-hvitlok",
        displayQuantity: 1,
        displayUnit: "stk",
        canonicalQuantity: 5,
        canonicalUnit: "g",
      }),
    ]);
    const issue = uncertainMatchIssue(0, "ing-hvitlok");
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "choose_match", {
          structuredPayload: { matchedIngredientId: "ing-lok" },
        }),
      ],
      NOW,
    );
    const updated = plan.recipe.ingredients[0]!;
    expect(updated.ingredientId).toBe("ing-lok");
    // Stk-massen er nullstilt → re-skåringen regner den ut fra den NYE ingrediensens standardvekt.
    expect(updated.canonicalQuantity).toBeUndefined();
    expect(updated.canonicalUnit).toBeUndefined();
    // Display-mengden (1 stk) beholdes.
    expect(updated.displayQuantity).toBe(1);
    expect(updated.displayUnit).toBe("stk");
    expect(plan.requeue).toBe(true);
  });

  it("choose_match beholder kanonisk masse for ikke-stk-linjer (g er ingrediens-uavhengig)", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-uklar",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      }),
    ]);
    const issue = uncertainMatchIssue(0, "ing-uklar");
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "choose_match", {
          structuredPayload: { matchedIngredientId: "ing-mel" },
        }),
      ],
      NOW,
    );
    const updated = plan.recipe.ingredients[0]!;
    expect(updated.ingredientId).toBe("ing-mel");
    expect(updated.canonicalQuantity).toBe(100);
    expect(updated.canonicalUnit).toBe("g");
  });

  it("choose_match hoppes over når matchedIngredientId mangler/er tom i payloaden", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-uklar", unspecifiedQuantity: true })]);
    const issue = uncertainMatchIssue(0, "ing-uklar");
    // structuredPayload kreves av skjemaet, men uten en (ikke-tom) matchedIngredientId-nøkkel.
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [resolution(issue.id, "choose_match", { structuredPayload: { matchedIngredientId: "  " } })],
      NOW,
    );
    expect(plan.recipe).toBe(recipe);
    expect(plan.outcomes[0]?.applied).toBe(false);
    expect(plan.outcomes[0]?.reason).toContain("matchedIngredientId");
  });

  it("choose_match med linjens egen ingrediens bekrefter koblingen uten å endre linjen (#713)", () => {
    const recipe = makeRecipe([
      line({
        ingredientId: "ing-loff",
        displayQuantity: 3,
        displayUnit: "stk",
        countedUnit: "skive",
        canonicalQuantity: 90,
        canonicalUnit: "g",
        sourceLines: ["2–3 slices bread"],
      }),
    ]);
    const issue = uncertainMatchIssue(0, "ing-loff");
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "choose_match", {
          structuredPayload: matchChoicePayload("ing-loff", recipe.ingredients[0]!),
        }),
      ],
      NOW,
    );
    expect(plan.outcomes[0]?.applied).toBe(true);
    expect(plan.resolvedIssueIds).toEqual([issue.id]);
    expect(plan.requeue).toBe(true);
    expect(plan.recipe.ingredients[0]).toEqual({
      ...recipe.ingredients[0],
      confirmedIngredientId: "ing-loff",
    });
  });

  it("choose_match kan bare bekrefte en usikker kobling, ikke lukke andre problemer", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const [issue] = detectRecipeShapeReviewIssues("cand-1", recipe.ingredients, TS);
    const plan = planReviewResolutions(
      recipe,
      [issue!],
      [
        resolution(issue!.id, "choose_match", {
          structuredPayload: { matchedIngredientId: "ing-salt" },
        }),
      ],
      NOW,
    );
    expect(plan.recipe).toBe(recipe);
    expect(plan.outcomes[0]?.reason).toContain("allerede");
  });

  it("et valg tatt for en annen linje, brukes ikke på linjen som nå har posisjonen (#713)", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-smor", unspecifiedQuantity: true })]);
    const issue = uncertainMatchIssue(0, "ing-smor");
    const plan = planReviewResolutions(
      recipe,
      [issue],
      [
        resolution(issue.id, "choose_match", {
          structuredPayload: matchChoicePayload("ing-loff", { ingredientId: "ing-loff" }),
        }),
      ],
      NOW,
    );
    expect(plan.recipe).toBe(recipe);
    expect(plan.resolvedIssueIds).toEqual([]);
    expect(plan.outcomes[0]?.reason).toContain("vurderes på nytt");
  });

  describe("en avgjørelse gjelder bare ingrediensen den ble tatt for (#943)", () => {
    const LATER = "2026-06-27T12:00:00.000Z";
    const unspecified = (name: string, optional = false) =>
      line({
        ingredientId: `ing-${name}`,
        unspecifiedQuantity: true,
        optional,
        sourceLines: [name],
      });
    // Som frikadellene: hvitløken fjernes, persillen godtas, og smøret rykker opp på persillens plass.
    const BEFORE = makeRecipe([
      grams("ing-kjott", 500),
      unspecified("hvitlok", true),
      unspecified("persille"),
      unspecified("smor"),
    ]);
    const FOUND = detectRecipeShapeReviewIssues("cand-1", BEFORE.ingredients, TS);
    const DECIDED = [
      resolution(FOUND[0]!.id, "remove"),
      resolution(FOUND[1]!.id, "accept_unspecified", {
        structuredPayload: { note: "etter smak" },
      }),
    ];
    const first = planReviewResolutions(BEFORE, FOUND, DECIDED, NOW);
    const resolved = new Set(first.resolvedIssueIds);
    const previous = FOUND.map((issue) =>
      resolved.has(issue.id) ? { ...issue, status: "resolved" as const } : issue,
    );
    const rerun = (before: ReviewIssue[], at: string) =>
      trackIssueLines(
        detectRecipeShapeReviewIssues("cand-1", first.recipe.ingredients, at),
        before,
        first.recipe.ingredients,
      );

    it("persillens avgjørelse brukes ikke på smøret som har overtatt linjen", () => {
      expect(first.recipe.ingredients.map(({ ingredientId }) => ingredientId)).toEqual([
        "ing-kjott",
        "ing-persille",
        "ing-smor",
      ]);
      const again = rerun(previous, NOW);
      expect(again).toHaveLength(1);
      expect(again[0]).toMatchObject({ id: FOUND[1]!.id, ingredientId: "ing-smor" });

      const second = planReviewResolutions(first.recipe, again, DECIDED, LATER);
      expect(second.recipe).toBe(first.recipe);
      expect(second.resolvedIssueIds).toEqual([]);
      expect(pendingReviewIssues(again, DECIDED)).toEqual(again);
      // Også når kjøringen i mellomtiden ikke fant noe på linjen.
      expect(pendingReviewIssues(rerun([], NOW), DECIDED)).toHaveLength(1);
      // Og i kjøringene etterpå, til smøret selv er avgjort.
      const third = rerun(again, LATER);
      expect(pendingReviewIssues(third, DECIDED)).toEqual(third);
    });

    it("smøret kan avgjøres med den samme id-en", () => {
      const again = rerun(previous, NOW);
      const own = resolution(again[0]!.id, "set_quantity", {
        structuredPayload: bindPayloadToLine(
          { displayQuantity: 20, displayUnit: "g" },
          first.recipe.ingredients[2]!,
        ),
        updatedAt: LATER,
      });
      expect(pendingReviewIssues(rerun(again, "2026-06-28T12:00:00.000Z"), [own])).toEqual([]);
      const plan = planReviewResolutions(first.recipe, again, [own], LATER);
      expect(plan.resolvedIssueIds).toEqual([again[0]!.id]);
      expect(plan.recipe.ingredients[2]).toMatchObject({ displayQuantity: 20 });
    });

    it("en avgjørelse som venter, følger med når linjen er den samme", () => {
      const waiting = resolution(FOUND[0]!.id, "remove");
      const again = trackIssueLines(
        detectRecipeShapeReviewIssues("cand-1", BEFORE.ingredients, NOW),
        FOUND,
        BEFORE.ingredients,
      );
      expect(again[0]?.firstFoundAt).toBeUndefined();
      expect(pendingReviewIssues(again, [waiting])).not.toContain(again[0]);
    });

    it("skiller to linjer med samme ingrediens på kildelinjen", () => {
      const lines = [
        { ...unspecified("smor"), sourceLines: ["butter for the dough"] },
        { ...unspecified("smor"), sourceLines: ["butter for frying"] },
      ];
      const detect = (ingredients: RecipeIngredient[], before: ReviewIssue[], at: string) =>
        trackIssueLines(
          detectRecipeShapeReviewIssues("cand-1", ingredients, at),
          before,
          ingredients,
        );
      const both = detect(lines, [], TS);
      const old = resolution(both[0]!.id, "accept_unspecified");
      expect(pendingReviewIssues(both, [old])).toEqual([both[1]]);
      const [left] = detect([lines[1]!], both, NOW);
      expect(left).toMatchObject({ id: both[0]!.id, firstFoundAt: NOW });
      expect(pendingReviewIssues([left!], [old])).toEqual([left]);
    });

    it("er problemlista eldre enn oppskriften, endres ikke linjen som står der nå", () => {
      const plan = planReviewResolutions(
        first.recipe,
        [FOUND[1]!],
        [resolution(FOUND[1]!.id, "remove")],
        NOW,
      );
      expect(plan.recipe).toBe(first.recipe);
      expect(plan.outcomes[0]?.applied).toBe(false);
    });
  });

  it("hopper over beslutning på ukjent issue", () => {
    const recipe = makeRecipe([line({ ingredientId: "ing-salt", unspecifiedQuantity: true })]);
    const plan = planReviewResolutions(
      recipe,
      [],
      [resolution("issue-finnes-ikke", "dismiss")],
      NOW,
    );
    expect(plan.outcomes[0]?.reason).toContain("Fant ikke issuet");
    expect(plan.recipe).toBe(recipe);
  });
});

describe("set_servings: et anslag når kilden ikke oppgir porsjoner (#674)", () => {
  const estimated = withServingsOrigin(
    makeRecipe([line({ ingredientId: "ing-mel", unspecifiedQuantity: true })]),
    {},
  );
  const issues = detectMissingServingsReviewIssues("cand-1", estimated, TS);
  const plan = (recipe: Recipe, payload: Record<string, unknown>) =>
    planReviewResolutions(
      recipe,
      issues,
      [resolution(issues[0]!.id, "set_servings", { structuredPayload: payload })],
      NOW,
    );

  it("setter antallet, beholder merket og ber om ny skåring", () => {
    const result = plan(estimated, { servings: 5 });
    expect(result.recipe).toMatchObject({
      servings: 5,
      servingsNotInSource: true,
      servingsEstimateApproved: true,
    });
    expect(result.requeue).toBe(true);
    expect(result.resolvedIssueIds).toEqual([issues[0]!.id]);
    // Et godkjent anslag blir ikke et nytt problem i neste kjøring.
    expect(detectMissingServingsReviewIssues("cand-1", result.recipe, TS)).toEqual([]);
  });

  it.each([{ servings: 0 }, { servings: 2.5 }, { servings: "4" }, {}])("avviser %j", (payload) => {
    const result = plan(estimated, payload);
    expect(result.recipe).toBe(estimated);
    expect(result.outcomes[0]?.applied).toBe(false);
  });

  it("regner tilbehør med én standardporsjon per person om til det nye antallet, også i stegene", () => {
    // Falafel: ett pitabrød à 75 g per person, 300 g for 4. For 6 personer: 6 × 75 = 450 g.
    const grams = (quantity: number) => ({
      displayQuantity: quantity,
      displayUnit: "g" as const,
      canonicalQuantity: quantity,
      canonicalUnit: "g" as const,
    });
    const falafel = Recipe.parse({
      ...estimated,
      servings: 4,
      ingredients: [
        line({ ingredientId: "ing-kikerter", ...grams(480) }),
        line({ ingredientId: "ing-pitabrod", ...grams(300), gramPerServing: 75 }),
      ],
      structuredSteps: [
        {
          id: "s-0",
          order: 0,
          kind: "gather_ingredients",
          text: "Finn frem kikerter og pitabrød.",
          ingredientRefs: [
            { recipeIngredientPosition: 0, displayQuantity: 480, displayUnit: "g" },
            { recipeIngredientPosition: 1, displayQuantity: 300, displayUnit: "g" },
          ],
        },
      ],
    });
    const quantities = (servings: number) => {
      const { recipe } = plan(falafel, { servings });
      return {
        lines: recipe.ingredients.map((item) => [item.displayQuantity, item.canonicalQuantity]),
        steps: recipe.structuredSteps?.[0]?.ingredientRefs.map((ref) => ref.displayQuantity),
      };
    };
    expect(quantities(4)).toEqual({
      lines: [
        [480, 480],
        [300, 300],
      ],
      steps: [480, 300],
    });
    expect(quantities(6)).toEqual({
      lines: [
        [480, 480],
        [450, 450],
      ],
      steps: [480, 450],
    });
    // En oppskrift der mengden ikke lenger følger antallet, er ugyldig.
    expect(Recipe.safeParse({ ...falafel, servings: 6 }).success).toBe(false);
  });

  it("rører ikke et antall som står i kilden", () => {
    const fromSource = withServingsOrigin(estimated, { servings: 2 });
    const result = plan(fromSource, { servings: 5 });
    expect(result.recipe).toBe(fromSource);
    expect(result.outcomes[0]?.applied).toBe(false);
  });
});

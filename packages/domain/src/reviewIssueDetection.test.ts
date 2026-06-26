import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "./recipe";
import type { RecipeStep } from "./recipeStep";
import { ReviewIssue } from "./reviewIssue";
import type { StepKind } from "./recipeStep";
import {
  detectEquipmentReviewIssues,
  detectMissingWelfareReviewIssues,
  detectPrepCookInconsistencyReviewIssues,
  detectRecipeShapeReviewIssues,
  detectUnusedIngredientReviewIssues,
  noteContainsQuantity,
  reviewIssueGateLabel,
} from "./reviewIssueDetection";

const TS = "2026-06-25T00:00:00.000Z";

function line(partial: Partial<RecipeIngredient> & { ingredientId: string }): RecipeIngredient {
  return { optional: false, ...partial } as RecipeIngredient;
}

/** Kortform: et handlingssteg (`cook`) som refererer de gitte ingredienslinje-posisjonene. */
function cookStep(id: string, order: number, positions: number[]): RecipeStep {
  return {
    id,
    order,
    kind: "cook",
    text: "Stek.",
    ingredientRefs: positions.map((recipeIngredientPosition) => ({ recipeIngredientPosition })),
    equipment: [],
    dependsOn: [],
  };
}

/** «Finn fram»-steget som lister ALLE ingrediensene (skal ikke telle som faktisk bruk). */
function gatherStep(positions: number[]): RecipeStep {
  return {
    id: "g-0",
    order: 0,
    kind: "gather_ingredients",
    text: "Finn fram.",
    ingredientRefs: positions.map((recipeIngredientPosition) => ({ recipeIngredientPosition })),
    equipment: [],
    dependsOn: [],
  };
}

describe("noteContainsQuantity", () => {
  it("flagger ulovlige mengde-/volum-/vekt-notater", () => {
    for (const note of [
      "ca. 2 kopper",
      "omtrent 100 g",
      "1 håndfull",
      "litt ekstra",
      "en klype",
      "rikelig",
      "ca 5 dl",
      "2 ss, smeltet",
    ]) {
      expect(noteContainsQuantity(note), note).toBe(true);
    }
  });

  it("godtar lovlige forberedelses-notater", () => {
    for (const note of [
      "uten frø",
      "finhakket",
      "revet",
      "romtemperert",
      "avrent",
      "delt i to",
      "skåret i grove biter",
      "i ingefær",
    ]) {
      expect(noteContainsQuantity(note), note).toBe(false);
    }
  });
});

describe("detectRecipeShapeReviewIssues", () => {
  it("flagger optional, unspecifiedQuantity og mengde-i-note – men ikke rene notater", () => {
    const issues = detectRecipeShapeReviewIssues(
      "cand-1",
      [
        line({ ingredientId: "ing-salt", unspecifiedQuantity: true }),
        line({ ingredientId: "ing-lok", optional: true }),
        line({ ingredientId: "ing-tomat", note: "ca. 2 kopper, uten frø" }),
        line({ ingredientId: "ing-egg", note: "romtemperert" }),
      ],
      TS,
    );
    expect(issues.map((i) => i.kind)).toEqual([
      "ill_defined_quantity",
      "optional_ingredient",
      "quantity_in_note",
    ]);
    expect(issues.every((i) => i.severity === "blocker")).toBe(true);
  });

  it("kobler issuet til riktig linje og ingrediens, med deterministisk id", () => {
    const [issue] = detectRecipeShapeReviewIssues(
      "cand-1",
      [line({ ingredientId: "ing-lok", optional: true })],
      TS,
    );
    expect(issue?.subjectType).toBe("recipe_line");
    expect(issue?.candidateId).toBe("cand-1");
    expect(issue?.ingredientId).toBe("ing-lok");
    expect(issue?.linePosition).toBe(0);
    expect(issue?.id).toBe("issue-cand-1-optional_ingredient-line0");
  });

  it("er deterministisk for samme inndata", () => {
    const lines = [line({ ingredientId: "ing-lok", optional: true })];
    expect(detectRecipeShapeReviewIssues("cand-1", lines, TS)).toEqual(
      detectRecipeShapeReviewIssues("cand-1", lines, TS),
    );
  });

  it("ren oppskrift gir ingen issues", () => {
    expect(
      detectRecipeShapeReviewIssues(
        "cand-1",
        [line({ ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", note: "finhakket" })],
        TS,
      ),
    ).toEqual([]);
  });
});

describe("detectEquipmentReviewIssues", () => {
  it("flagger utstyr som ikke nevnes i stegene, men ikke det som brukes", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["Kjele", "Stor bolle", "Stekepanne"],
      ["Kok pastaen i kjelen.", "Visp sausen i bollen."],
      TS,
    );
    // Kjele → «kjelen», Stor bolle → «bollen» (hovednavn); Stekepanne nevnes ikke.
    expect(issues.map((i) => i.equipmentName)).toEqual(["Stekepanne"]);
    const [issue] = issues;
    expect(issue?.kind).toBe("unused_equipment");
    expect(issue?.severity).toBe("warning");
    expect(issue?.subjectType).toBe("equipment");
    expect(issue?.id).toBe("issue-cand-1-unused_equipment-stekepanne");
  });

  it("tom utstyrsliste gir ingen issues", () => {
    expect(detectEquipmentReviewIssues("cand-1", [], ["Kok alt."], TS)).toEqual([]);
  });
});

describe("detectUnusedIngredientReviewIssues", () => {
  const lines = [
    line({ ingredientId: "ing-lok" }),
    line({ ingredientId: "ing-gulrot" }),
    line({ ingredientId: "ing-salt" }),
  ];

  it("flagger ingen issues når alle linjene brukes i et handlingssteg", () => {
    const steps = [gatherStep([0, 1, 2]), cookStep("s-1", 1, [0, 1, 2])];
    expect(detectUnusedIngredientReviewIssues("cand-1", lines, steps, TS)).toEqual([]);
  });

  it("flagger en linje som bare ligger i «finn fram», men aldri i et handlingssteg", () => {
    // Gulrot (posisjon 1) refereres kun av gather-steget – aldri brukt i tilberedningen.
    const steps = [gatherStep([0, 1, 2]), cookStep("s-1", 1, [0, 2])];
    const issues = detectUnusedIngredientReviewIssues("cand-1", lines, steps, TS);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("unused_ingredient");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.linePosition).toBe(1);
    expect(issues[0]?.ingredientId).toBe("ing-gulrot");
  });

  it("hopper over pynt (isGarnish)", () => {
    const withGarnish = [...lines, line({ ingredientId: "ing-persille", isGarnish: true })];
    const steps = [gatherStep([0, 1, 2, 3]), cookStep("s-1", 1, [0, 1, 2])];
    // Persille (posisjon 3) er pynt og flagges ikke selv om den ikke brukes i et steg.
    expect(detectUnusedIngredientReviewIssues("cand-1", withGarnish, steps, TS)).toEqual([]);
  });

  it("gir ingen issues uten strukturerte steg (mangler grunnlag for å bedømme bruk)", () => {
    expect(detectUnusedIngredientReviewIssues("cand-1", lines, undefined, TS)).toEqual([]);
    expect(detectUnusedIngredientReviewIssues("cand-1", lines, [], TS)).toEqual([]);
  });

  it("gir deterministiske, stabile id-er", () => {
    const steps = [cookStep("s-1", 0, [0, 2])];
    const a = detectUnusedIngredientReviewIssues("cand-1", lines, steps, TS);
    const b = detectUnusedIngredientReviewIssues("cand-1", lines, steps, "2026-07-01T00:00:00.000Z");
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

describe("detectPrepCookInconsistencyReviewIssues", () => {
  /** Et steg av vilkårlig type i en gitt sekvensposisjon. */
  function step(order: number, kind: StepKind, text = `Steg ${order}`): RecipeStep {
    return { id: `s-${order}`, order, kind, text, ingredientRefs: [], equipment: [], dependsOn: [] };
  }

  it("flagger et forberedelsessteg som står etter at tilberedingen har begynt", () => {
    const steps = [
      step(0, "prep", "Hakk løken."),
      step(1, "cook", "Stek løken."),
      step(2, "prep", "Riv osten."), // forberedelse etter tilbereding → feilplassert
      step(3, "serve", "Server."),
    ];
    const issues = detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("prep_cook_inconsistency");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.subjectType).toBe("recipe_step");
    expect(issues[0]?.stepOrder).toBe(2);
    expect(issues[0]?.id).toBe("issue-cand-1-prep_cook_inconsistency-step2");
    expect(issues[0]?.explanation).toContain("Forberedelser");
    expect(issues[0]?.explanation).toContain("Tilbereding");
  });

  it("gir ingen issues når fasene kommer i riktig rekkefølge", () => {
    const steps = [
      step(0, "preheat", "Forvarm ovnen."),
      step(1, "prep", "Skjær grønnsakene."),
      step(2, "cook", "Stek alt."),
      step(3, "bake", "Inn i ovnen."),
      step(4, "serve", "Server."),
    ];
    expect(detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS)).toEqual([]);
  });

  it("ignorerer «finn fram»-stegene (de har ingen fase)", () => {
    const steps = [
      gatherStep([0]),
      { id: "ge", order: 1, kind: "gather_equipment" as StepKind, text: "Finn utstyr.", ingredientRefs: [], equipment: [], dependsOn: [] },
      step(2, "prep", "Hakk."),
      step(3, "cook", "Stek."),
    ];
    expect(detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS)).toEqual([]);
  });

  it("sorterer på order før den vurderer rekkefølgen", () => {
    // Samme sekvens som første test, men gitt i tilfeldig rekkefølge.
    const steps = [step(3, "serve"), step(1, "cook"), step(2, "prep"), step(0, "prep")];
    const issues = detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.stepOrder).toBe(2);
  });

  it("flagger hvert feilplassert steg, men beholder den passerte fasen som referanse", () => {
    const steps = [
      step(0, "cook", "Stek."),
      step(1, "prep", "Hakk persille."), // feil
      step(2, "measure", "Mål opp buljong."), // også feil (measure = Forberedelser)
    ];
    const issues = detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS);
    expect(issues.map((i) => i.stepOrder)).toEqual([1, 2]);
  });

  it("gir ingen issues uten strukturerte steg", () => {
    expect(detectPrepCookInconsistencyReviewIssues("cand-1", undefined, TS)).toEqual([]);
    expect(detectPrepCookInconsistencyReviewIssues("cand-1", [], TS)).toEqual([]);
  });

  it("er deterministisk (id uavhengig av detectedAt)", () => {
    const steps = [step(0, "cook"), step(1, "prep")];
    const a = detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS);
    const b = detectPrepCookInconsistencyReviewIssues("cand-1", steps, "2026-07-01T00:00:00.000Z");
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

describe("detectMissingWelfareReviewIssues", () => {
  it("flagger animalske linjer uten velferdsbevis, men ikke plante- eller dekte linjer", () => {
    const issues = detectMissingWelfareReviewIssues(
      "cand-1",
      [
        { ingredientId: "ing-kylling", linePosition: 0, welfareRelevant: true, hasWelfareEvidence: false },
        { ingredientId: "ing-melk", linePosition: 1, welfareRelevant: true, hasWelfareEvidence: true },
        { ingredientId: "ing-gulrot", linePosition: 2, welfareRelevant: false, hasWelfareEvidence: false },
      ],
      TS,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("missing_welfare");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.subjectType).toBe("recipe_line");
    expect(issues[0]?.ingredientId).toBe("ing-kylling");
    expect(issues[0]?.linePosition).toBe(0);
    expect(issues[0]?.id).toBe("issue-cand-1-missing_welfare-line0");
  });

  it("gir ingen issues når alle animalske linjer har velferdsbevis", () => {
    expect(
      detectMissingWelfareReviewIssues(
        "cand-1",
        [{ ingredientId: "ing-melk", linePosition: 0, welfareRelevant: true, hasWelfareEvidence: true }],
        TS,
      ),
    ).toEqual([]);
  });

  it("er deterministisk (id uavhengig av detectedAt)", () => {
    const lines = [
      { ingredientId: "ing-kylling", linePosition: 0, welfareRelevant: true, hasWelfareEvidence: false },
    ];
    const a = detectMissingWelfareReviewIssues("cand-1", lines, TS);
    const b = detectMissingWelfareReviewIssues("cand-1", lines, "2026-07-01T00:00:00.000Z");
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

describe("reviewIssueGateLabel", () => {
  it("gir kort etikett med linjenummer (1-basert)", () => {
    const issue = ReviewIssue.parse({
      id: "i1",
      kind: "optional_ingredient",
      severity: "blocker",
      subjectType: "recipe_line",
      candidateId: "c",
      linePosition: 1,
      explanation: "x",
      detectedAt: TS,
    });
    expect(reviewIssueGateLabel(issue)).toBe("Valgfri ingrediens (linje 2)");
  });

  it("inkluderer utstyrsnavn for equipment-issues", () => {
    const issue = ReviewIssue.parse({
      id: "i2",
      kind: "unused_equipment",
      severity: "warning",
      subjectType: "equipment",
      candidateId: "c",
      equipmentName: "Liten bolle",
      explanation: "x",
      detectedAt: TS,
    });
    expect(reviewIssueGateLabel(issue)).toBe("Ubrukt utstyr/beholder: Liten bolle");
  });
});

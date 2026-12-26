import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "./recipe";
import { RecipeStep } from "./recipeStep";
import { openBlockerIssues, resolutionActionsForIssueKind, ReviewIssue } from "./reviewIssue";
import type { StepKind } from "./recipeStep";
import {
  detectCompositeIngredientReviewIssues,
  detectContainerInconsistencyReviewIssues,
  detectEquipmentReviewIssues,
  detectMissingEnvironmentReviewIssues,
  detectMissingKcalScalingReviewIssues,
  detectMissingNutritionReviewIssues,
  detectMissingPriceReviewIssues,
  detectMissingWeightReviewIssues,
  detectMissingWelfareReviewIssues,
  detectPrepCookInconsistencyReviewIssues,
  detectRecipeShapeReviewIssues,
  detectRemovedIngredientInStepsReviewIssues,
  detectUncertainIngredientMatchReviewIssues,
  detectUnusedIngredientReviewIssues,
  reviewIssueGateLabel,
  unconfirmedLineMatches,
  UNCERTAIN_MATCH_CONFIDENCE_THRESHOLD,
  type DataCoverageLine,
  type KcalScalingFacts,
  type UncertainIngredientMatchLine,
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
    introducesContainers: [],
    usesContainerIds: [],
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
    introducesContainers: [],
    usesContainerIds: [],
    dependsOn: [],
  };
}

describe("detectRecipeShapeReviewIssues (ADR 0173: kun uklar mengde)", () => {
  it("flagger KUN uspesifisert mengde – ikke optional eller mengde-i-notat", () => {
    const issues = detectRecipeShapeReviewIssues(
      "cand-1",
      [
        line({ ingredientId: "ing-salt", unspecifiedQuantity: true }),
        // Valgfri MED tydelig mengde → ikke flagget (fullt publiserbar).
        line({ ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", optional: true }),
        // Notat med mengde-token, men linjen har en tydelig mengde → notat er ren info, ikke flagget.
        line({
          ingredientId: "ing-tomat",
          displayQuantity: 2,
          displayUnit: "stk",
          note: "ca. 2 kopper",
        }),
      ],
      TS,
    );
    expect(issues.map((i) => i.kind)).toEqual(["ill_defined_quantity"]);
    expect(issues[0]?.severity).toBe("blocker");
  });

  it("valgfri ingrediens med tydelig mengde gir INGEN kort (Sitronsaft 4 ss, valgfritt)", () => {
    expect(
      detectRecipeShapeReviewIssues(
        "cand-1",
        [
          line({
            ingredientId: "ing-sitronsaft",
            optional: true,
            displayQuantity: 4,
            displayUnit: "ss",
          }),
        ],
        TS,
      ),
    ).toEqual([]);
  });

  it("mengde i notat gir INGEN kort når linjen har en strukturert mengde (bytteforslag)", () => {
    expect(
      detectRecipeShapeReviewIssues(
        "cand-1",
        [
          line({
            ingredientId: "ing-mvt-dill",
            displayQuantity: 1,
            displayUnit: "ss",
            note: "kan byttes med ¼ ss estragon",
          }),
        ],
        TS,
      ),
    ).toEqual([]);
  });

  it("kobler issuet til riktig linje og ingrediens, med deterministisk id", () => {
    const [issue] = detectRecipeShapeReviewIssues(
      "cand-1",
      [line({ ingredientId: "ing-salt", unspecifiedQuantity: true })],
      TS,
    );
    expect(issue?.subjectType).toBe("recipe_line");
    expect(issue?.candidateId).toBe("cand-1");
    expect(issue?.ingredientId).toBe("ing-salt");
    expect(issue?.linePosition).toBe(0);
    expect(issue?.id).toBe("issue-cand-1-ill_defined_quantity-line0");
  });

  it("viser kildelinjen når kilden oppgir mengden, også for en linje som er godtatt (#609)", () => {
    const sourceLine = "½ cup vegetable oil (sunflower or corn oil) for frying";
    const oil = line({
      ingredientId: "ing-mvt-solsikkeolje",
      unspecifiedQuantity: true,
      note: "til frityrsteking",
      sourceLines: [sourceLine],
    });
    const salt = line({
      ingredientId: "ing-mvt-salt",
      unspecifiedQuantity: true,
      unspecifiedAccepted: true,
      sourceLines: ["Salt, to taste"],
    });
    const issues = detectRecipeShapeReviewIssues(
      "cand-1",
      [oil, salt, { ...oil, unspecifiedAccepted: true }],
      TS,
    );
    expect(issues.map((issue) => issue.linePosition)).toEqual([0, 2]);
    expect(issues[0]).toMatchObject({
      kind: "ill_defined_quantity",
      severity: "blocker",
      context: { sourceLine },
    });
    expect(issues[0]?.explanation).toContain(sourceLine);
  });

  it("er deterministisk for samme inndata", () => {
    const lines = [line({ ingredientId: "ing-salt", unspecifiedQuantity: true })];
    expect(detectRecipeShapeReviewIssues("cand-1", lines, TS)).toEqual(
      detectRecipeShapeReviewIssues("cand-1", lines, TS),
    );
  });

  it("ren oppskrift gir ingen issues", () => {
    expect(
      detectRecipeShapeReviewIssues(
        "cand-1",
        [
          line({
            ingredientId: "ing-lok",
            displayQuantity: 1,
            displayUnit: "stk",
            note: "finhakket",
          }),
        ],
        TS,
      ),
    ).toEqual([]);
  });
});

describe("detectEquipmentReviewIssues", () => {
  it("flagger ikke-implisitt utstyr som ikke nevnes i stegene, men ikke det som brukes", () => {
    const issues = detectEquipmentReviewIssues(
      "cand-1",
      ["Kjele", "Stor bolle", "Vaffeljern"],
      ["Kok pastaen i kjelen.", "Visp sausen i bollen."],
      TS,
    );
    // Kjele → «kjelen» (implisitt, aldri flagget), Stor bolle → «bollen» (nevnt); Vaffeljern (ikke-
    // implisitt spesialutstyr) nevnes ikke og flagges. Implisitt redskap gir aldri støy (repo-eier).
    expect(issues.map((i) => i.equipmentName)).toEqual(["Vaffeljern"]);
    const [issue] = issues;
    expect(issue?.kind).toBe("unused_equipment");
    expect(issue?.severity).toBe("warning");
    expect(issue?.subjectType).toBe("equipment");
    expect(issue?.id).toBe("issue-cand-1-unused_equipment-vaffeljern");
  });

  it("tom utstyrsliste gir ingen issues", () => {
    expect(detectEquipmentReviewIssues("cand-1", [], ["Kok alt."], TS)).toEqual([]);
  });

  it("«mål opp» uten eksplisitt tall impliserer målebeger (Fase B-funn 2)", () => {
    // Mengden ligger i ingredientRefs, ikke i trinnteksten – «mål opp» skal likevel dekke redskapet.
    const withPhrase = detectEquipmentReviewIssues(
      "cand-1",
      ["Målebeger"],
      ["Mål opp buljongen og sett den til side."],
      TS,
    );
    expect(withPhrase).toEqual([]);
    // Presens tolereres også («måler opp»).
    const presens = detectEquipmentReviewIssues(
      "cand-1",
      ["Målebeger"],
      ["Du måler opp buljongen i neste steg."],
      TS,
    );
    expect(presens).toEqual([]);
    // Kontroll 1: «mål opp» MED tall etter er ren veiing/volum – da avgjør enhets-grenene, og et
    // målebeger som aldri brukes til volum er fortsatt ekte ubrukt.
    const weighing = detectEquipmentReviewIssues(
      "cand-1",
      ["Målebeger"],
      ["Mål opp 200 g mel og bland med sukkeret."],
      TS,
    );
    expect(weighing.map((i) => i.kind)).toEqual(["unused_equipment"]);
    // Kontroll 2: uten måle-handling i det hele tatt er målebegeret ekte ubrukt.
    const without = detectEquipmentReviewIssues("cand-1", ["Målebeger"], ["Server salaten."], TS);
    expect(without.map((i) => i.kind)).toEqual(["unused_equipment"]);
  });

  it("entall/flertall-stammetrim i reservestien: «suppeboller» matcher «suppebolle» (Fase B-funn 3)", () => {
    // «Suppeboller» er utenfor vokabularet (sammensetning – «bolle» krever ordgrense) og går via
    // substring-reservestien. Flertall på lista skal matche entall i steget.
    const matched = detectEquipmentReviewIssues(
      "cand-1",
      ["Suppeboller"],
      ["Hell suppen i hver suppebolle og server."],
      TS,
    );
    expect(matched).toEqual([]);
    // Bestemt flertall («suppebollene») matcher også entall i steget.
    const definite = detectEquipmentReviewIssues(
      "cand-1",
      ["Suppebollene"],
      ["Hell suppen i hver suppebolle og server."],
      TS,
    );
    expect(definite).toEqual([]);
    // Kontroll 1: nevnes de ikke i det hele tatt, flagges de fortsatt.
    const unused = detectEquipmentReviewIssues("cand-1", ["Suppeboller"], ["Kok suppen."], TS);
    expect(unused.map((i) => i.kind)).toEqual(["unused_equipment"]);
    // Kontroll 2: korte stammer trimmes IKKE («former» ↔ verbet «form» er en kollisjon, ikke bruk) –
    // ubrukte former flagges fortsatt selv om deigen formes for hånd.
    const shortStem = detectEquipmentReviewIssues(
      "cand-1",
      ["Former"],
      ["Form deigen for hånd og la den heve."],
      TS,
    );
    expect(shortStem.map((i) => i.kind)).toEqual(["unused_equipment"]);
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
    const b = detectUnusedIngredientReviewIssues(
      "cand-1",
      lines,
      steps,
      "2026-07-01T00:00:00.000Z",
    );
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

describe("detectPrepCookInconsistencyReviewIssues", () => {
  /** Et steg av vilkårlig type i en gitt sekvensposisjon. */
  function step(order: number, kind: StepKind, text = `Steg ${order}`): RecipeStep {
    return {
      id: `s-${order}`,
      order,
      kind,
      text,
      ingredientRefs: [],
      equipment: [],
      introducesContainers: [],
      usesContainerIds: [],
      dependsOn: [],
    };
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
      {
        id: "ge",
        order: 1,
        kind: "gather_equipment" as StepKind,
        text: "Finn utstyr.",
        ingredientRefs: [],
        equipment: [],
        introducesContainers: [],
        usesContainerIds: [],
        dependsOn: [],
      },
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

  it("unntar eksplisitte parallellsteg («… mens suppen koker», Fase B-funn 1)", () => {
    const steps = [
      step(0, "cook", "Kok suppen."),
      step(1, "prep", "Rist brødet mens suppen koker."), // bevisst parallelt – ikke feilplassert
      step(2, "serve", "Server."),
    ];
    expect(detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS)).toEqual([]);
    // Kontroll: «mens» uten en pågående handling er ingen parallellmarkør – steget flagges fortsatt.
    const nonParallel = [
      step(0, "cook", "Kok suppen."),
      step(1, "prep", "Skjær agurken mens den fortsatt er kald."),
    ];
    const flagged = detectPrepCookInconsistencyReviewIssues("cand-1", nonParallel, TS);
    expect(flagged.map((i) => i.stepOrder)).toEqual([1]);
  });

  it("unntar garnityr-steg (alle ingredientRefs peker på isGarnish-linjer, Fase B-funn 1)", () => {
    const ingredients = [
      line({ ingredientId: "ing-tomat" }),
      line({ ingredientId: "ing-persille", isGarnish: true }),
    ];
    const garnishStep: RecipeStep = {
      ...step(1, "prep", "Hakk persillen til pynt."),
      ingredientRefs: [{ recipeIngredientPosition: 1 }],
    };
    const steps = [step(0, "cook", "Kjør suppen i blenderen."), garnishStep];
    expect(detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS, ingredients)).toEqual([]);
    // Kontroll 1: peker steget på en IKKE-garnityr-linje, flagges det fortsatt.
    const nonGarnishStep: RecipeStep = {
      ...step(1, "prep", "Hakk tomaten."),
      ingredientRefs: [{ recipeIngredientPosition: 0 }],
    };
    const flagged = detectPrepCookInconsistencyReviewIssues(
      "cand-1",
      [step(0, "cook", "Kjør suppen i blenderen."), nonGarnishStep],
      TS,
      ingredients,
    );
    expect(flagged.map((i) => i.stepOrder)).toEqual([1]);
    // Kontroll 2: uten ingredienser (kalleren sendte ikke lista) gjelder ikke garnityr-unntaket.
    const withoutIngredients = detectPrepCookInconsistencyReviewIssues(
      "cand-1",
      [step(0, "cook", "Kjør suppen i blenderen."), garnishStep],
      TS,
    );
    expect(withoutIngredients.map((i) => i.stepOrder)).toEqual([1]);
    // Kontroll 3: unntaket gjelder KUN forberedelses-steg – et tilberedingssteg etter servering er
    // feilplassert også når det bare gjelder garnityr.
    const cookAfterServe: RecipeStep = {
      ...step(2, "cook", "Stek baconbitene til pynt."),
      ingredientRefs: [{ recipeIngredientPosition: 1 }],
    };
    const lateCook = detectPrepCookInconsistencyReviewIssues(
      "cand-1",
      [step(0, "cook", "Kok suppen."), step(1, "serve", "Server suppen."), cookAfterServe],
      TS,
      ingredients,
    );
    expect(lateCook.map((i) => i.stepOrder)).toEqual([2]);
  });

  it("er deterministisk (id uavhengig av detectedAt)", () => {
    const steps = [step(0, "cook"), step(1, "prep")];
    const a = detectPrepCookInconsistencyReviewIssues("cand-1", steps, TS);
    const b = detectPrepCookInconsistencyReviewIssues("cand-1", steps, "2026-07-01T00:00:00.000Z");
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

describe("detectContainerInconsistencyReviewIssues", () => {
  /** Et steg med valgfrie beholder-felter. */
  function step(partial: {
    order: number;
    kind?: StepKind;
    text?: string;
    introducesContainers?: { id: string; label: string }[];
    usesContainerIds?: string[];
  }): RecipeStep {
    return RecipeStep.parse({
      id: `s-${partial.order}`,
      order: partial.order,
      kind: partial.kind ?? "prep",
      text: partial.text ?? `Steg ${partial.order}`,
      introducesContainers: partial.introducesContainers ?? [],
      usesContainerIds: partial.usesContainerIds ?? [],
    });
  }

  it("gir ingen issues for en konsistent kobling", () => {
    const steps = [
      step({
        order: 0,
        kind: "prep",
        introducesContainers: [{ id: "lokbolle", label: "løkbolle" }],
      }),
      step({ order: 1, kind: "cook", usesContainerIds: ["lokbolle"] }),
    ];
    expect(detectContainerInconsistencyReviewIssues("cand-1", steps, TS)).toEqual([]);
  });

  it("flagger en ukjent beholder som recipe_step-warning med stegtekst", () => {
    const steps = [
      step({
        order: 0,
        kind: "cook",
        text: "Ha innholdet i sausskålen i gryta.",
        usesContainerIds: ["saus"],
      }),
    ];
    const issues = detectContainerInconsistencyReviewIssues("cand-1", steps, TS);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("container_inconsistency");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.subjectType).toBe("recipe_step");
    expect(issues[0]?.stepOrder).toBe(0);
    expect(issues[0]?.explanation).toContain("Ha innholdet i sausskålen i gryta.");
    expect(issues[0]?.context).toMatchObject({
      problemKind: "unknown_container",
      containerId: "saus",
    });
  });

  it("gir distinkte id-er for to feilende beholdere på samme steg", () => {
    const steps = [step({ order: 0, kind: "cook", usesContainerIds: ["a", "b"] })];
    const issues = detectContainerInconsistencyReviewIssues("cand-1", steps, TS);
    expect(issues).toHaveLength(2);
    expect(new Set(issues.map((i) => i.id)).size).toBe(2);
  });

  it("gir distinkte id-er når samme beholder/steg gir to ULIKE delfeil", () => {
    // Ett steg innfører «bolle» to ganger og beholderen brukes aldri → duplicate_introduction OG
    // unused_container på samme (steg, beholder). Uten delfeil-diskriminant ville de kollidert.
    const steps = [
      step({
        order: 0,
        kind: "prep",
        introducesContainers: [
          { id: "bolle", label: "bolle A" },
          { id: "bolle", label: "bolle B" },
        ],
      }),
    ];
    const issues = detectContainerInconsistencyReviewIssues("cand-1", steps, TS);
    const kinds = issues.map((i) => (i.context as { problemKind: string }).problemKind).sort();
    expect(kinds).toEqual(["duplicate_introduction", "unused_container"]);
    expect(new Set(issues.map((i) => i.id)).size).toBe(2);
  });

  it("deduplikerer identiske delfeil (samme beholder listet flere ganger på ett steg)", () => {
    const steps = [step({ order: 0, kind: "cook", usesContainerIds: ["saus", "saus"] })];
    const issues = detectContainerInconsistencyReviewIssues("cand-1", steps, TS);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.context).toMatchObject({
      problemKind: "unknown_container",
      containerId: "saus",
    });
  });

  it("flagger en ubrukt beholder", () => {
    const steps = [
      step({
        order: 0,
        kind: "prep",
        introducesContainers: [{ id: "krydderskal", label: "krydderskål" }],
      }),
      step({ order: 1, kind: "cook", text: "Stek." }),
    ];
    const issues = detectContainerInconsistencyReviewIssues("cand-1", steps, TS);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.context).toMatchObject({ problemKind: "unused_container" });
    expect(issues[0]?.explanation).toContain("krydderskål");
  });

  it("gir ingen issues uten strukturerte steg", () => {
    expect(detectContainerInconsistencyReviewIssues("cand-1", undefined, TS)).toEqual([]);
    expect(detectContainerInconsistencyReviewIssues("cand-1", [], TS)).toEqual([]);
  });

  it("er deterministisk (id uavhengig av detectedAt)", () => {
    const steps = [step({ order: 0, kind: "cook", usesContainerIds: ["saus"] })];
    const a = detectContainerInconsistencyReviewIssues("cand-1", steps, TS);
    const b = detectContainerInconsistencyReviewIssues("cand-1", steps, "2026-07-01T00:00:00.000Z");
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

describe("detectMissingWelfareReviewIssues", () => {
  it("flagger animalske linjer uten velferdsbevis, men ikke plante- eller dekte linjer", () => {
    const issues = detectMissingWelfareReviewIssues(
      "cand-1",
      [
        {
          ingredientId: "ing-kylling",
          linePosition: 0,
          welfareRelevant: true,
          hasWelfareEvidence: false,
        },
        {
          ingredientId: "ing-melk",
          linePosition: 1,
          welfareRelevant: true,
          hasWelfareEvidence: true,
        },
        {
          ingredientId: "ing-gulrot",
          linePosition: 2,
          welfareRelevant: false,
          hasWelfareEvidence: false,
        },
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
        [
          {
            ingredientId: "ing-melk",
            linePosition: 0,
            welfareRelevant: true,
            hasWelfareEvidence: true,
          },
        ],
        TS,
      ),
    ).toEqual([]);
  });

  it("er deterministisk (id uavhengig av detectedAt)", () => {
    const lines = [
      {
        ingredientId: "ing-kylling",
        linePosition: 0,
        welfareRelevant: true,
        hasWelfareEvidence: false,
      },
    ];
    const a = detectMissingWelfareReviewIssues("cand-1", lines, TS);
    const b = detectMissingWelfareReviewIssues("cand-1", lines, "2026-07-01T00:00:00.000Z");
    expect(a[0]?.id).toBe(b[0]?.id);
  });
});

function coverage(
  partial: Partial<DataCoverageLine> & { ingredientId: string; linePosition: number },
): DataCoverageLine {
  return { relevant: true, hasEvidence: false, ...partial };
}

describe("detectMissingEnvironmentReviewIssues", () => {
  it("flagger relevante linjer uten miljøbevis (warning, recipe_line), men hopper over dekte/ikke-relevante", () => {
    const issues = detectMissingEnvironmentReviewIssues(
      "cand-1",
      [
        coverage({ ingredientId: "ing-storfe", linePosition: 0, hasEvidence: false }),
        coverage({ ingredientId: "ing-gulrot", linePosition: 1, hasEvidence: true }),
        coverage({ ingredientId: "ing-eksempel", linePosition: 2, relevant: false }),
      ],
      TS,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("missing_environment");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.subjectType).toBe("recipe_line");
    expect(issues[0]?.ingredientId).toBe("ing-storfe");
    expect(issues[0]?.id).toBe("issue-cand-1-missing_environment-line0");
  });

  it("er deterministisk (id uavhengig av detectedAt)", () => {
    const lines = [coverage({ ingredientId: "ing-storfe", linePosition: 0 })];
    expect(detectMissingEnvironmentReviewIssues("cand-1", lines, TS)[0]?.id).toBe(
      detectMissingEnvironmentReviewIssues("cand-1", lines, "2026-07-01T00:00:00.000Z")[0]?.id,
    );
  });
});

describe("detectMissingNutritionReviewIssues", () => {
  it("flagger relevante linjer uten næringsbevis (warning), men hopper over dekte/ikke-relevante", () => {
    const issues = detectMissingNutritionReviewIssues(
      "cand-1",
      [
        coverage({ ingredientId: "ing-x", linePosition: 0, hasEvidence: false }),
        coverage({ ingredientId: "ing-y", linePosition: 1, hasEvidence: true }),
        coverage({ ingredientId: "ing-z", linePosition: 2, relevant: false }),
      ],
      TS,
    );
    expect(issues.map((i) => i.ingredientId)).toEqual(["ing-x"]);
    expect(issues[0]?.kind).toBe("missing_nutrition");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.id).toBe("issue-cand-1-missing_nutrition-line0");
  });
});

describe("detectMissingPriceReviewIssues", () => {
  it("flagger relevante linjer uten prisbevis (warning), men hopper over dekte/ikke-relevante", () => {
    const issues = detectMissingPriceReviewIssues(
      "cand-1",
      [
        coverage({ ingredientId: "ing-laks", linePosition: 0, hasEvidence: false }),
        coverage({ ingredientId: "ing-ris", linePosition: 1, hasEvidence: true }),
        coverage({ ingredientId: "ing-x", linePosition: 2, relevant: false }),
      ],
      TS,
    );
    expect(issues.map((i) => i.ingredientId)).toEqual(["ing-laks"]);
    expect(issues[0]?.kind).toBe("missing_price");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.id).toBe("issue-cand-1-missing_price-line0");
  });
});

describe("detectCompositeIngredientReviewIssues", () => {
  it("flagger kun linjer som matcher en kjent oppskriftstittel (warning), med tittel i kontekst", () => {
    const issues = detectCompositeIngredientReviewIssues(
      "cand-1",
      [
        {
          ingredientId: "ing-pesto",
          linePosition: 0,
          ingredientName: "Pesto",
          matchedRecipeTitle: "Pesto",
        },
        {
          ingredientId: "ing-salt",
          linePosition: 1,
          ingredientName: "Salt",
          matchedRecipeTitle: undefined,
        },
      ],
      TS,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("composite_ingredient");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.subjectType).toBe("recipe_line");
    expect(issues[0]?.ingredientId).toBe("ing-pesto");
    expect(issues[0]?.context?.matchedRecipeTitle).toBe("Pesto");
    expect(issues[0]?.id).toBe("issue-cand-1-composite_ingredient-line0");
  });

  it("tar med matchedRecipeId i kontekst når den er kjent (forhåndsfyller link_subrecipe, ADR 0121)", () => {
    const issues = detectCompositeIngredientReviewIssues(
      "cand-1",
      [
        {
          ingredientId: "ing-pesto",
          linePosition: 0,
          ingredientName: "Pesto",
          matchedRecipeTitle: "Pesto",
          matchedRecipeId: "recipe-pesto",
        },
      ],
      TS,
    );
    expect(issues[0]?.context?.matchedRecipeId).toBe("recipe-pesto");
  });

  it("gir ingen issues når ingen linje matcher en kjent oppskrift", () => {
    expect(
      detectCompositeIngredientReviewIssues(
        "cand-1",
        [{ ingredientId: "ing-salt", linePosition: 0, ingredientName: "Salt" }],
        TS,
      ),
    ).toEqual([]);
  });
});

describe("detectUncertainIngredientMatchReviewIssues", () => {
  const matchLine = (
    partial: Partial<UncertainIngredientMatchLine> & {
      ingredientId: string;
      linePosition: number;
      mergeConfidence: number;
    },
  ): UncertainIngredientMatchLine => ({
    matchedIngredientName: "Løk",
    mergeReason: "Sannsynlig samme råvare.",
    ...partial,
  });

  it("flagger en match under terskelen (blocker), med confidence/grunn i kontekst", () => {
    const issues = detectUncertainIngredientMatchReviewIssues(
      "cand-1",
      [
        matchLine({
          ingredientId: "ing-lok",
          linePosition: 0,
          mergeConfidence: 0.72,
          matchedIngredientName: "Løk",
        }),
        matchLine({ ingredientId: "ing-salt", linePosition: 1, mergeConfidence: 0.95 }),
      ],
      TS,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("uncertain_ingredient_match");
    expect(issues[0]?.severity).toBe("blocker");
    expect(issues[0]?.subjectType).toBe("recipe_line");
    expect(issues[0]?.ingredientId).toBe("ing-lok");
    expect(issues[0]?.context?.mergeConfidence).toBe(0.72);
    expect(issues[0]?.context?.matchedIngredientName).toBe("Løk");
    expect(issues[0]?.explanation).toContain("72 %");
    expect(issues[0]?.id).toBe("issue-cand-1-uncertain_ingredient_match-line0");
  });

  it("flagger ikke en match nøyaktig på terskelen (≥ terskel slipper gjennom)", () => {
    expect(
      detectUncertainIngredientMatchReviewIssues(
        "cand-1",
        [
          matchLine({
            ingredientId: "ing-x",
            linePosition: 0,
            mergeConfidence: UNCERTAIN_MATCH_CONFIDENCE_THRESHOLD,
          }),
        ],
        TS,
      ),
    ).toEqual([]);
  });

  it("tar med kanoniseringsforbehold i konteksten når de finnes", () => {
    const [issue] = detectUncertainIngredientMatchReviewIssues(
      "cand-1",
      [
        matchLine({
          ingredientId: "ing-lok",
          linePosition: 0,
          mergeConfidence: 0.73,
          reviewFlags: ["Ulikt statenavn"],
        }),
      ],
      TS,
    );
    expect(issue?.context?.reviewFlags).toEqual(["Ulikt statenavn"]);
  });
});

describe("detectMissingKcalScalingReviewIssues", () => {
  const base: KcalScalingFacts = {
    hasAnyKcalEvidence: true,
    scalable: true,
    contributingLines: 3,
    resolvedLines: 3,
    unresolvedMassLines: 0,
  };

  it("gir ingen issue når energidata mangler helt", () => {
    expect(
      detectMissingKcalScalingReviewIssues("cand-1", { ...base, hasAnyKcalEvidence: false }, TS),
    ).toEqual([]);
  });

  it("gir ingen issue når energien kan skaleres", () => {
    expect(detectMissingKcalScalingReviewIssues("cand-1", base, TS)).toEqual([]);
  });

  it("flagger (recipe_candidate, warning) når kcal-dekningen er delvis", () => {
    const issues = detectMissingKcalScalingReviewIssues(
      "cand-1",
      { ...base, scalable: false, contributingLines: 2, resolvedLines: 3 },
      TS,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]?.kind).toBe("missing_kcal_scaling");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.subjectType).toBe("recipe_candidate");
    expect(issues[0]?.linePosition).toBeUndefined();
    expect(issues[0]?.id).toBe("issue-cand-1-missing_kcal_scaling");
    expect(issues[0]?.explanation).toContain("2 av 3");
  });

  it("flagger når masse ikke er fullt løst, selv om kcal-bevis finnes på de løste linjene", () => {
    const issues = detectMissingKcalScalingReviewIssues(
      "cand-1",
      { ...base, scalable: false, unresolvedMassLines: 1 },
      TS,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]?.explanation).toContain("1 linjer mangler masse");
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

describe("detectMissingWeightReviewIssues (#582)", () => {
  const lines = [
    line({ ingredientId: "ing-pasta", displayQuantity: 300, displayUnit: "g" }),
    line({
      ingredientId: "ing-spinat",
      displayQuantity: 1,
      displayUnit: "stk",
      countedUnit: "pakke",
      sourceLines: ["1 pack of frozen spinach"],
    }),
    line({ ingredientId: "ing-vanilje", displayQuantity: 0.5, displayUnit: "ts" }),
  ];

  it("navngir ingrediensen, mengden og grunnen, og holder publisering tilbake", () => {
    const issues = detectMissingWeightReviewIssues(
      "cand-1",
      lines,
      [
        {
          linePosition: 1,
          ingredientId: "ing-spinat",
          ingredientName: "Spinat",
          missing: "piece",
        },
        {
          linePosition: 2,
          ingredientId: "ing-vanilje",
          ingredientName: "Vaniljeekstrakt",
          missing: "density",
        },
      ],
      TS,
    );
    expect(issues).toHaveLength(2);
    expect(issues.map((issue) => ReviewIssue.parse(issue).severity)).toEqual([
      "blocker",
      "blocker",
    ]);
    expect(issues[0]).toMatchObject({
      kind: "missing_weight",
      ingredientId: "ing-spinat",
      linePosition: 1,
      context: { sourceLine: "1 pack of frozen spinach" },
    });
    expect(issues[0]!.explanation).toContain("«Spinat»");
    expect(issues[0]!.explanation).toContain("«1 pakke»");
    expect(issues[0]!.explanation).toContain("hva det veier");
    expect(issues[1]!.explanation).toContain("«0,5 ts»");
    expect(issues[1]!.explanation).toContain("volum");
    expect(openBlockerIssues(issues)).toHaveLength(2);
  });

  it("gir én sak når flere råvarer i en underoppskrift mangler vekt", () => {
    const missing = ["Chili", "Hvitløk"].map((ingredientName) => ({
      linePosition: 1,
      ingredientId: `ing-${ingredientName}`,
      ingredientName,
      missing: "piece" as const,
    }));
    const issues = detectMissingWeightReviewIssues("cand-1", lines, missing, TS);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.explanation).toContain("«Chili», «Hvitløk»");
  });

  it("peker på råvaren og underoppskriften når det er der vekten mangler (#748)", () => {
    const [found] = detectMissingWeightReviewIssues(
      "cand-1",
      lines,
      [
        {
          linePosition: 1,
          ingredientId: "ing-tomat",
          ingredientName: "Tomat",
          missing: "density",
          subRecipeTitle: "Pico de gallo",
        },
      ],
      TS,
    );
    expect(found!.explanation).toContain("«Tomat» i underoppskriften «Pico de gallo» mangler vekt");
    expect(found!.explanation).toContain("skal ikke endres");
  });

  it("kan ikke fjernes eller avvises, bare få en vekt", () => {
    expect(resolutionActionsForIssueKind("missing_weight")).toEqual([
      "set_quantity",
      "link_subrecipe",
      "requeue",
    ]);
  });
});

describe("unconfirmedLineMatches (#713)", () => {
  const match = (linePosition: number, ingredientId: string, mergeConfidence: number) => ({
    linePosition,
    ingredientId,
    decision: "match_existing" as const,
    mergeConfidence,
    mergeReason: "Test.",
    reviewFlags: [],
  });
  const confidences = (...args: Parameters<typeof unconfirmedLineMatches>) =>
    [...unconfirmedLineMatches(...args)].map(([position, item]) => [
      position,
      item.mergeConfidence,
    ]);

  it("hopper over en bekreftet kobling, men ikke når ingrediensen er byttet etterpå", () => {
    const matches = [match(0, "ing-loff", 0.78)];
    const confirmed = { ingredientId: "ing-loff", confirmedIngredientId: "ing-loff" };
    expect(confidences([confirmed], matches)).toEqual([]);
    expect(confidences([{ ...confirmed, confirmedIngredientId: "ing-pitabrod" }], matches)).toEqual(
      [[0, 0.78]],
    );
  });

  it("bruker ikke den gamle sikkerheten på en linje som har fått en annen ingrediens", () => {
    expect(confidences([{ ingredientId: "ing-pitabrod" }], [match(0, "ing-loff", 0.78)])).toEqual(
      [],
    );
  });

  it("følger ingrediensen når en linje er fjernet, og velger det minst sikre treffet", () => {
    const matches = [
      match(0, "ing-egg", 0.97),
      match(1, "ing-lok", 0.95),
      match(2, "ing-lok", 0.72),
      match(3, "ing-smor", 0.95),
    ];
    // Egg er fjernet: løk står nå på 0 og 1, smør på 2 (der den usikre løken sto).
    expect(
      confidences(
        [{ ingredientId: "ing-lok" }, { ingredientId: "ing-lok" }, { ingredientId: "ing-smor" }],
        matches,
      ),
    ).toEqual([
      [0, 0.72],
      [1, 0.72],
      [2, 0.95],
    ]);
  });
});

describe("detectRemovedIngredientInStepsReviewIssues", () => {
  const OLIVES = [{ ingredientId: "ing-oliven", name: "Oliven, svart" }];
  const detect = (steps: string[], removed = OLIVES, remaining = [{ name: "Olivenolje" }]) =>
    detectRemovedIngredientInStepsReviewIssues("cand-1", removed, remaining, steps, TS);

  it("melder et steg som nevner ingrediensen, også i bøyd form, og kan avvises", () => {
    const step = "Bland alle grønnsakene sammen med olivenene inn i bulguren.";
    const [issue, ...rest] = detect(["Finhakk persillen.", step]);
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({
      kind: "removed_ingredient_in_steps",
      severity: "warning",
      ingredientId: "ing-oliven",
    });
    expect(issue!.explanation).toContain(step);
    expect(resolutionActionsForIssueKind(issue!.kind)).toEqual([
      "edit_steps",
      "dismiss",
      "requeue",
    ]);
  });

  it("melder ikke et annet ord som begynner likt, eller en ingrediens som fortsatt er med", () => {
    expect(detect(["Rør olivenolje inn i bulguren."])).toEqual([]);
    expect(
      detect(
        ["Finhakk paprikaen."],
        [{ ingredientId: "ing-paprika-gronn", name: "Paprika" }],
        [{ name: "Rød paprika" }],
      ),
    ).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  Explanation,
  Ingredient,
  PORTION_REFERENCE_VERSION,
  Recipe,
  RecipeCandidate,
  Score,
  EvidenceItem,
  ReviewIssue,
  gapDimensionKey,
} from "@etisk-mat/domain";
import { createStubModelClient, type ModelClient } from "@etisk-mat/agents";
import { recipeOverallConfidence, runReviewStep, runScoreStep } from "./steps";
import type { PipelineStores } from "./steps";

const TS = "2026-06-13T00:00:00.000Z";

function stores(saved: { candidates: RecipeCandidate[] }): PipelineStores {
  let idCounter = 0;
  return {
    candidates: { save: (c) => (saved.candidates.push(c), Promise.resolve()) },
    rejected: { existsByFingerprint: () => Promise.resolve(false), save: () => Promise.resolve() },
    corpus: {
      hasFingerprint: () => Promise.resolve(false),
      findComparableRecipes: () => Promise.resolve([]),
    },
    ingredients: {
      listCanonical: () => Promise.resolve([]),
      saveDraft: () => Promise.resolve(),
      getById: () => Promise.resolve(undefined),
    },
    evidence: {
      nutritionFor: () => Promise.resolve([]),
      environmentFor: () => Promise.resolve([]),
      welfareFor: () => Promise.resolve([]),
    },
    now: () => new Date(TS),
    createId: () => `run-${(idCounter += 1)}`,
  };
}

function candidate(): RecipeCandidate {
  return RecipeCandidate.parse({
    id: "cand-1",
    status: "equipped",
    sourceRecordId: "src-test",
    sourceUrl: "https://www.example.com/x",
    fingerprint: "url:example.com/x",
    recipeId: "recipe-test",
    provenanceRunIds: ["a", "b", "c", "d", "e", "f"],
    discoveredAt: TS,
    statusChangedAt: TS,
  });
}

function recipe(): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Testrett",
    slug: "testrett",
    servings: 2,
    categories: { meals: [], servingRoles: ["hovedrett"], dishTypes: [] },
    portions: {
      source: { servings: 2 },
      review: {
        servings: 2,
        reason: "Vanlig porsjon.",
        certainty: "høy",
        reference: PORTION_REFERENCE_VERSION,
      },
      completeFor: [],
      servedWith: [{ side: "brod", inSource: false }],
    },
    ingredients: [
      {
        ingredientId: "ing-x",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      },
    ],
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

function score(confidence: number, isExampleData = false): Score {
  return Score.parse({
    subjectType: "recipe",
    subjectId: "recipe-test",
    dimension: "health",
    value: 70,
    confidence,
    formulaVersion: "health-recipe@1.0.0",
    computedAt: TS,
    explanation: { summary: "Test", factors: [], evidenceIds: [], caveats: [] },
    isExampleData,
  });
}

const explanation: Explanation = Explanation.parse({
  subjectType: "recipe",
  shortText: "Kort forklaring.",
  technicalText: "Teknisk forklaring.",
  caveats: ["Grovt estimat."],
});

const PASS = JSON.stringify({
  status: "pass",
  criticalFindings: [],
  noncriticalFindings: [],
  requiredActions: [],
  publishBlockers: [],
});
const PASS_WARN = JSON.stringify({
  status: "pass_with_warnings",
  noncriticalFindings: [{ category: "skjult_usikkerhet", detail: "Lav dekning." }],
});
const FAIL = JSON.stringify({
  status: "fail",
  criticalFindings: [{ category: "overtolkning", detail: "Tall mer presise enn grunnlaget." }],
  publishBlockers: ["Helseskåren overtolker et tynt grunnlag."],
});

describe("recipeOverallConfidence", () => {
  it("er laveste delskår-confidence", () => {
    expect(recipeOverallConfidence([score(0.8), score(0.3), score(0.6)])).toBe(0.3);
  });
  it("er 0 uten skårer", () => {
    expect(recipeOverallConfidence([])).toBe(0);
  });
});

describe("runReviewStep", () => {
  it("skeptiker pass + høy confidence ⇒ published, med skårer påført", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const client: ModelClient = createStubModelClient(() => PASS);
    const scores = [score(0.8)];
    const result = await runReviewStep(
      candidate(),
      recipe(),
      scores,
      explanation,
      client,
      stores(saved),
    );

    expect(result.outcome).toBe("advanced");
    expect(result.data?.published).toBe(true);
    expect(result.data?.decision.status).toBe("publish");
    expect(result.candidate.status).toBe("published");
    // Gikk innom reviewed → published (gyldig statusmaskin-sti).
    expect(saved.candidates.map((c) => c.status)).toEqual(["reviewed", "published"]);
    // Skårene er påført den publiserte oppskriften, og status er satt.
    expect(result.data?.recipe.scores).toHaveLength(1);
    expect(result.data?.recipe.status).toBe("published");
  });

  it("publiserer ikke en ellers klar rett før porsjonen er vurdert (ADR 20270101-h4x4)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const { portions: _portions, ...unreviewed } = recipe();
    const result = await runReviewStep(
      candidate(),
      unreviewed,
      [score(0.8)],
      explanation,
      createStubModelClient(() => PASS),
      stores(saved),
    );
    expect(result.data?.decision.blockers).toEqual(["Porsjonen er ikke vurdert"]);
    expect(result.candidate.status).toBe("needs_review");
  });

  it("publiserer ikke en ellers klar rett uten serveringsrolle (#825)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const { categories: _categories, ...uncategorized } = recipe();
    const result = await runReviewStep(
      candidate(),
      uncategorized,
      [score(0.8)],
      explanation,
      createStubModelClient(() => PASS),
      stores(saved),
    );
    expect(result.data?.decision.blockers).toEqual(["Mangler serveringsrolle."]);
    expect(result.candidate.status).toBe("needs_review");
  });

  it("viser skeptikeren kildelinjen bak hver ingrediens, og gjør funn om feil kobling til en sak på linjen (#787)", async () => {
    const requests: string[] = [];
    const detected: ReviewIssue[] = [];
    const [line] = recipe().ingredients;
    // Eldre linjer viser ikke til kilden. Det skal ikke se ut som om kilden mangler dem.
    const lines = [{ ...line!, sourceLines: ["3 serrano chili peppers"] }, line!];
    await runReviewStep(
      candidate(),
      { ...recipe(), ingredients: lines },
      [score(0.8)],
      explanation,
      createStubModelClient((request) => {
        requests.push(JSON.stringify(request));
        return JSON.stringify({
          status: "pass_with_warnings",
          noncriticalFindings: [
            { category: "merge_identitet", detail: "Kilden sier serrano.", linePosition: 0 },
          ],
        });
      }),
      {
        ...stores({ candidates: [] }),
        reviewIssues: {
          listFor: () => Promise.resolve([]),
          save: (_candidateId, issues) => (detected.push(...issues), Promise.resolve()),
        },
      },
    );
    expect(requests.join()).toContain("← «3 serrano chili peppers»");
    expect(requests.join()).toContain("← kildelinjen er ikke registrert");
    expect(detected).toContainEqual(
      expect.objectContaining({
        kind: "uncertain_ingredient_match",
        linePosition: 0,
        explanation: expect.stringContaining("Kilden sier serrano."),
      }),
    );
  });

  it("holder tilbake en ellers klar rett når antallet porsjoner er et anslag (#674)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const result = await runReviewStep(
      candidate(),
      { ...recipe(), servingsNotInSource: true },
      [score(0.8)],
      explanation,
      createStubModelClient(() => PASS),
      stores(saved),
    );
    expect(result.data?.published).toBe(false);
    expect(result.candidate.status).toBe("needs_review");
    expect(result.data?.decision.blockers.join(" ")).toContain(
      "Kilden oppgir ikke antall porsjoner",
    );
  });

  it("et registrert avvik fra kilden overlever kjøringen og holder retten tilbake til det er rettet (#881)", async () => {
    const deviation = ReviewIssue.parse({
      id: "issue-cand-1-source_deviation-line0",
      kind: "source_deviation",
      severity: "blocker",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      linePosition: 0,
      ingredientId: "ing-x",
      explanation: "Mengden avviker fra kilden.",
      detectedAt: TS,
      context: { sourceText: "use half of it" },
    });
    const review = async (status: ReviewIssue["status"]) => {
      const issues = new Map<string, ReviewIssue[]>([["cand-1", [{ ...deviation, status }]]]);
      const result = await runReviewStep(
        candidate(),
        recipe(),
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {}),
      );
      const kept = issues.get("cand-1")?.find(({ id }) => id === deviation.id)?.status;
      return { published: result.data?.published, kept };
    };
    expect(await review("open")).toEqual({ published: false, kept: "open" });
    expect(await review("resolved")).toEqual({ published: true, kept: "resolved" });
  });

  it("merker et problem som nytt når en annen ingrediens hadde id-en i forrige kjøring (#943)", async () => {
    const unspecified: Recipe = {
      ...recipe(),
      ingredients: [
        ...recipe().ingredients,
        { ingredientId: "ing-smor", unspecifiedQuantity: true, optional: false },
      ],
    };
    const id = "issue-cand-1-ill_defined_quantity-line1";
    const before = ReviewIssue.parse({
      id,
      kind: "ill_defined_quantity",
      severity: "blocker",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      linePosition: 1,
      ingredientId: "ing-persille",
      explanation: "Mengden er uspesifisert.",
      status: "resolved",
      detectedAt: TS,
    });
    const issues = new Map<string, ReviewIssue[]>([["cand-1", [before]]]);
    const run = async () => {
      await runReviewStep(
        candidate(),
        unspecified,
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {}),
      );
      return issues.get("cand-1")!.find((issue) => issue.id === id)!;
    };
    const found = await run();
    expect(found).toMatchObject({ ingredientId: "ing-smor", status: "open" });
    expect(found.firstFoundAt).toBe(found.detectedAt);
    // Neste kjøring finner det samme problemet, og tidspunktet følger med.
    expect((await run()).firstFoundAt).toBe(found.firstFoundAt);
  });

  it("et spørsmål som er åpnet på nytt, forsvinner ikke selv om kjøringen ikke finner det (#924)", async () => {
    const reopened = ReviewIssue.parse({
      id: "issue-cand-1-uncertain_coating-line0",
      kind: "uncertain_coating",
      severity: "blocker",
      subjectType: "recipe_line",
      candidateId: "cand-1",
      linePosition: 0,
      ingredientId: "ing-x",
      explanation: "Avgjør paneringen på nytt.",
      detectedAt: TS,
      context: { reopenedAt: TS },
    });
    const issues = new Map<string, ReviewIssue[]>([["cand-1", [reopened]]]);
    const result = await runReviewStep(
      candidate(),
      recipe(),
      [score(0.8)],
      explanation,
      createStubModelClient(() => PASS),
      storesWithIngredients({ candidates: [] }, issues, {}),
    );
    expect(result.data?.published).toBe(false);
    expect(issues.get("cand-1")?.map(({ id }) => id)).toContain(reopened.id);
  });

  it("lav confidence ⇒ PUBLISERES med notat (ADR 0093/0094: «Ikke vurdert» + rangeres sist bærer ærligheten)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const client: ModelClient = createStubModelClient(() => PASS_WARN);
    const result = await runReviewStep(
      candidate(),
      recipe(),
      [score(0.3)],
      explanation,
      client,
      stores(saved),
    );

    // Tidligere (ADR 0070) holdt confidence-gulvet denne tilbake; nå publiseres levedyktige tynne
    // retter, og confidence-gulvet er av for oppskrifter.
    expect(result.data?.published).toBe(true);
    expect(result.data?.decision.status).toBe("publish");
    expect(result.candidate.status).toBe("published");
    expect(saved.candidates.map((c) => c.status)).toEqual(["reviewed", "published"]);
    expect(result.data?.decision.blockers).toEqual([]);
    expect(result.data?.decision.notes.join(" ")).toContain("Lav samlet confidence");
  });

  it("ingen beregnet skår ⇒ holdt tilbake til needs_review (ingenting å vise, ADR 0094)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const client: ModelClient = createStubModelClient(() => PASS);
    // En rett uten noen delskår skal ikke auto-publiseres selv om gulvet er av.
    const result = await runReviewStep(
      candidate(),
      recipe(),
      [],
      explanation,
      client,
      stores(saved),
    );

    expect(result.data?.published).toBe(false);
    expect(result.data?.decision.status).toBe("hold");
    expect(result.candidate.status).toBe("needs_review");
    expect(result.data?.decision.blockers.join(" ")).toContain("Ingen skår");
  });

  it("eksempeldata-skår holder en ekte rett tilbake (Codex P2)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const client: ModelClient = createStubModelClient(() => PASS);
    // Ekte rett (recipe.isExampleData = false), men skåren er eksempeldata (arvet fra en
    // eksempel-ingrediens via recipeScoresV1) og høy confidence ⇒ skal IKKE publiseres.
    const result = await runReviewStep(
      candidate(),
      recipe(),
      [score(0.9, true)],
      explanation,
      client,
      stores(saved),
    );

    expect(result.data?.published).toBe(false);
    expect(result.candidate.status).toBe("needs_review");
    expect(result.data?.decision.blockers.join(" ")).toContain("Eksempeldata");
  });

  it("skeptiker fail (publiseringsblokker) ⇒ needs_review (forkaster ikke automatisk)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const client: ModelClient = createStubModelClient(() => FAIL);
    const result = await runReviewStep(
      candidate(),
      recipe(),
      [score(0.9)],
      explanation,
      client,
      stores(saved),
    );

    expect(result.data?.published).toBe(false);
    expect(result.candidate.status).toBe("needs_review");
    // Ikke rejected: en skeptiker-fail betyr «trenger bedre grunnlag», ikke at retten er ugyldig.
    expect(saved.candidates.some((c) => c.status === "rejected")).toBe(false);
  });

  it("uspesifisert mengde ⇒ needs_review + review-issue persistert (ADR 0102/0173)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issuesByCandidate = new Map<string, ReviewIssue[]>();
    const withIssues: PipelineStores = {
      ...stores(saved),
      reviewIssues: {
        save: (candidateId, issues) => {
          issuesByCandidate.set(candidateId, issues);
          return Promise.resolve();
        },
        listFor: (candidateId) => Promise.resolve(issuesByCandidate.get(candidateId) ?? []),
      },
    };
    const client: ModelClient = createStubModelClient(() => PASS);
    // Ellers publiserbar (pass + høy confidence). Det ENESTE som holder den igjen er en uklar mengde:
    // `optional` og notat-tekst flagges bevisst ikke lenger (ADR 0173) – kun uspesifisert mengde.
    const recipeWithUnspecified = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-x",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
        // Valgfri MED tydelig mengde → skal IKKE holde retten igjen (ingen kort).
        { ingredientId: "ing-y", displayQuantity: 1, displayUnit: "stk", optional: true },
        // Uspesifisert mengde → holder retten til needs_review.
        { ingredientId: "ing-z", unspecifiedQuantity: true },
      ],
    });
    const result = await runReviewStep(
      candidate(),
      recipeWithUnspecified,
      [score(0.9)],
      explanation,
      client,
      withIssues,
    );

    expect(result.candidate.status).toBe("needs_review");
    expect(result.data?.decision.status).toBe("hold");
    expect(result.data?.decision.blockers.join(" ")).toContain("Uklar/uspesifisert mengde");
    const kinds = issuesByCandidate.get("cand-1")?.map((i) => i.kind) ?? [];
    expect(kinds).toContain("ill_defined_quantity");
    // Den valgfrie linjen med tydelig mengde skal IKKE gi et kort.
    expect(kinds).not.toContain("optional_ingredient");
  });

  // ── Fase 2-deteksjoner (ADR 0111): miljø/pris-dekningshull + sammensatt rett ──

  function ingredient(id: string, canonicalName: string): Ingredient {
    return Ingredient.parse({
      id,
      canonicalName,
      slug: id,
      category: "grønnsak",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
  }

  /** Minimalt miljøbevis – deteksjonen sjekker bare at det FINNES (lengde), ikke innholdet. */
  function envEvidence(ingredientId: string): EvidenceItem {
    return {
      subjectType: "ingredient",
      subjectId: ingredientId,
      dimension: "environment",
      valueBasis: "per_kg",
      valueUnit: "kg_co2e",
      value: 1,
    } as EvidenceItem;
  }

  /** kcal-bevis (health, per_100g) – feltene `findNutrientValue` leser av. */
  function kcalEvidence(ingredientId: string): EvidenceItem {
    return EvidenceItem.parse({
      id: `ev-kcal-${ingredientId}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: "kcal=200",
      dimension: "health",
      valueBasis: "per_100g",
      valueUnit: "kcal",
      value: 200,
      source: { id: "srcmeta-test", sourceType: "database", title: "T", retrievedAt: TS },
      confidence: 0.9,
      retrievedAt: TS,
    });
  }

  function storesWithIngredients(
    saved: { candidates: RecipeCandidate[] },
    issuesByCandidate: Map<string, ReviewIssue[]>,
    overrides: Partial<PipelineStores>,
  ): PipelineStores {
    const base = stores(saved);
    return {
      ...base,
      ...overrides,
      reviewIssues: {
        save: (candidateId, issues) => (
          issuesByCandidate.set(candidateId, issues),
          Promise.resolve()
        ),
        listFor: (candidateId) => Promise.resolve(issuesByCandidate.get(candidateId) ?? []),
      },
    };
  }

  it("holder retten tilbake når et steg nevner en ingrediens som er tatt ut", async () => {
    const names = new Map([
      ["ing-a", ingredient("ing-a", "Bulgur")],
      ["ing-oliven", ingredient("ing-oliven", "Oliven")],
    ]);
    const review = async (steps: string[]) => {
      const issues = new Map<string, ReviewIssue[]>();
      const result = await runReviewStep(
        candidate(),
        Recipe.parse({
          ...recipe(),
          ingredients: [{ ...recipe().ingredients[0], ingredientId: "ing-a" }],
          removedIngredientIds: ["ing-oliven"],
          steps,
        }),
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {
          ingredients: {
            listCanonical: () => Promise.resolve([]),
            saveDraft: () => Promise.resolve(),
            getById: (id) => Promise.resolve(names.get(id)),
          },
        }),
      );
      const kinds = (issues.get("cand-1") ?? []).map((issue) => issue.kind);
      return [result.data?.published, kinds.includes("removed_ingredient_in_steps")];
    };
    expect(await review(["Bland bulgur og oliven i en kjele."])).toEqual([false, true]);
    expect(await review(["Bland bulgur i en kjele."])).toEqual([true, false]);
  });

  it("holder tilbake en ellers klar rett når en ingrediens mangler vekt (#582)", async () => {
    const review = async (spinach: Partial<Ingredient>, line: Record<string, unknown>) => {
      const issues = new Map<string, ReviewIssue[]>();
      const ingredients = new Map([
        ["ing-a", ingredient("ing-a", "Pasta")],
        ["ing-b", { ...ingredient("ing-b", "Spinat"), ...spinach }],
      ]);
      const result = await runReviewStep(
        candidate(),
        Recipe.parse({
          ...recipe(),
          ingredients: [
            { ...recipe().ingredients[0], ingredientId: "ing-a" },
            { ingredientId: "ing-b", ...line },
          ],
        }),
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {
          ingredients: {
            listCanonical: () => Promise.resolve([]),
            saveDraft: () => Promise.resolve(),
            getById: (id) => Promise.resolve(ingredients.get(id)),
          },
        }),
      );
      return {
        published: result.data?.published,
        blockers: result.data?.decision.blockers.join(" "),
        weightIssues: (issues.get("cand-1") ?? []).filter((i) => i.kind === "missing_weight"),
      };
    };
    const onePack = { displayQuantity: 1, displayUnit: "stk", countedUnit: "pakke" };

    const held = await review({}, onePack);
    expect(held.published).toBe(false);
    expect(held.blockers).toContain("Mangler vekt");
    expect(held.weightIssues).toMatchObject([{ linePosition: 1, ingredientId: "ing-b" }]);

    // Med en kildebelagt pakkevekt er linjen med i skårene, og da er det ingenting å holde tilbake.
    const ready = await review({ gramPerCountedUnit: { pakke: 450 } }, onePack);
    expect(ready).toMatchObject({ published: true, weightIssues: [] });
  });

  it("holder tilbake kjøtt oppgitt i vekt til det er avgjort om vekten er med bein (#868)", async () => {
    const review = async (
      edibleWeight?: { fraction: number; foodId?: string },
      lineOverride: object = {},
    ) => {
      const issues = new Map<string, ReviewIssue[]>();
      const chicken = {
        ...ingredient("ing-x", "Kylling"),
        category: "kjøtt" as const,
        densityGramPerMl: 1,
      };
      const result = await runReviewStep(
        candidate(),
        Recipe.parse({
          ...recipe(),
          ingredients: [
            {
              ingredientId: "ing-x",
              displayQuantity: 1350,
              displayUnit: "g",
              canonicalQuantity: 1350,
              canonicalUnit: "g",
              sourceLines: ["3 lbs (1350 g), chicken parts with skin removed"],
              ...(edibleWeight ? { edibleWeight } : {}),
              ...lineOverride,
            },
          ],
        }),
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {
          ingredients: {
            listCanonical: () => Promise.resolve([]),
            saveDraft: () => Promise.resolve(),
            getById: () => Promise.resolve(chicken),
          },
        }),
      );
      const kinds = (issues.get("cand-1") ?? []).map(({ kind }) => kind);
      return {
        published: result.data?.published,
        asked: kinds.includes("uncertain_edible_weight"),
        missingWeight: kinds.includes("missing_weight"),
      };
    };
    const ready = { published: true, asked: false, missingWeight: false };
    expect(await review()).toEqual({ published: false, asked: true, missingWeight: false });
    expect(await review({ fraction: 0.74, foodId: "03.332" })).toEqual(ready);
    expect(await review({ fraction: 1 })).toEqual(ready);
    // Oppgitt med bein og uten kjent andel: én sak når vekten er i gram, og manglende vekt når den er i volum.
    const withBone = { note: "med bein" };
    expect(await review(undefined, withBone)).toMatchObject({ asked: true, missingWeight: false });
    const volume = { displayUnit: "ml", canonicalUnit: "ml", ...withBone };
    expect(await review(undefined, volume)).toEqual({
      published: false,
      asked: false,
      missingWeight: true,
    });
  });

  it("holder tilbake ris til det er avgjort om den er målt kokt (#932)", async () => {
    const review = async (over: object = {}) => {
      const issues = new Map<string, ReviewIssue[]>();
      const rice = {
        ...ingredient("ing-x", "Ris"),
        densityGramPerMl: 0.8,
        cookedForm: { dryFraction: 0.32, densityGramPerMl: 0.73 },
      };
      const line = {
        ingredientId: "ing-x",
        displayQuantity: 474,
        displayUnit: "ml",
        canonicalQuantity: 474,
        canonicalUnit: "ml",
        condition: "kokt",
        sourceLines: ["2 cups day-old rice"],
        ...over,
      };
      const result = await runReviewStep(
        candidate(),
        Recipe.parse({ ...recipe(), ingredients: [line] }),
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {
          ingredients: {
            listCanonical: () => Promise.resolve([]),
            saveDraft: () => Promise.resolve(),
            getById: () => Promise.resolve(rice),
          },
        }),
      );
      const kinds = (issues.get("cand-1") ?? []).map(({ kind }) => kind);
      return {
        published: result.data?.published,
        asked: kinds.includes("uncertain_cooked_amount"),
        missingWeight: kinds.includes("missing_weight"),
      };
    };
    // Én sak, ikke også en om manglende vekt.
    expect(await review()).toEqual({ published: false, asked: true, missingWeight: false });
    const ready = { published: true, asked: false, missingWeight: false };
    expect(await review({ measuredAs: "cooked" })).toEqual(ready);
    expect(await review({ sourceLines: ["2 cups cooked, cooled rice"] })).toEqual(ready);
  });

  it("holder tilbake panert mat til det er avgjort hvilke linjer som er panering (#869)", async () => {
    const byId = new Map([
      ["ing-fisk", { ...ingredient("ing-fisk", "Torsk"), category: "fisk_skalldyr" as const }],
      ["ing-mel", ingredient("ing-mel", "Hvetemel")],
    ]);
    const review = async (roles: readonly string[], fishLine: object = {}) => {
      const issues = new Map<string, ReviewIssue[]>();
      const lineOf = (ingredientId: string, index: number, quantity: number) => ({
        ingredientId,
        displayQuantity: quantity,
        displayUnit: "g",
        canonicalQuantity: quantity,
        canonicalUnit: "g",
        ...(roles[index] ? { coating: { role: roles[index] } } : {}),
      });
      const result = await runReviewStep(
        candidate(),
        Recipe.parse({
          ...recipe(),
          structuredSteps: undefined,
          ingredients: [
            { ...lineOf("ing-fisk", 0, 600), note: "filet uten bein", ...fishLine },
            lineOf("ing-mel", 1, 200),
          ],
          equipment: [],
          steps: ["Vend torsken i melet, og stek den."],
        }),
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {
          ingredients: {
            listCanonical: () => Promise.resolve([]),
            saveDraft: () => Promise.resolve(),
            getById: (id: string) => Promise.resolve(byId.get(id)),
          },
        }),
      );
      const found = (issues.get("cand-1") ?? [])
        .filter(({ kind }) => kind === "uncertain_coating" || kind === "missing_weight")
        .map(({ kind, linePosition }) => `${kind} ${linePosition}`);
      return { published: result.data?.published, found };
    };
    expect(await review([])).toEqual({ published: false, found: ["uncertain_coating 1"] });
    expect(await review(["coated", "flour"])).toEqual({ published: true, found: [] });
    expect(await review(["", "none"])).toEqual({ published: true, found: [] });
    // Maten er tatt ut av avgjørelsen: spørsmålet stilles på nytt, og bare én gang.
    expect(await review(["", "flour"])).toEqual({
      published: false,
      found: ["uncertain_coating 1"],
    });
    // Mangler fisken vekt, er det den saken som må løses, ikke en til på melet.
    const withoutWeight = {
      displayQuantity: 4,
      displayUnit: "stk",
      canonicalQuantity: undefined,
      canonicalUnit: undefined,
    };
    expect(await review(["coated", "flour"], withoutWeight)).toEqual({
      published: false,
      found: ["missing_weight 0"],
    });
  });

  it("flagger missing_environment for en reell linje uten miljøbevis – kun når en miljøkilde er aktiv (source-active)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const ingredients = new Map([
      ["ing-a", ingredient("ing-a", "Gulrot")],
      ["ing-b", ingredient("ing-b", "Løk")],
    ]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
      // ing-a har klimatall og økotoksisitet, ing-b mangler ⇒ kilden er aktiv, og ing-b er et ekte hull.
      evidence: {
        nutritionFor: () => Promise.resolve([]),
        environmentFor: (id) =>
          Promise.resolve(
            id === "ing-a"
              ? [envEvidence("ing-a"), { ...envEvidence("ing-a"), valueUnit: "ctue_ecotox" }]
              : // Et avskogingsflagg er ikke klimatall (#750).
                [
                  {
                    ...envEvidence("ing-b"),
                    valueBasis: "absolute",
                    valueUnit: "biodiversity_risk",
                  },
                ],
          ),
        welfareFor: () => Promise.resolve([]),
      },
    });
    const recipeTwoLines = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-a",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
        {
          ingredientId: "ing-b",
          displayQuantity: 50,
          displayUnit: "g",
          canonicalQuantity: 50,
          canonicalUnit: "g",
        },
      ],
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    await runReviewStep(candidate(), recipeTwoLines, [score(0.9)], explanation, client, s);

    const env = (issues.get("cand-1") ?? []).filter((i) => i.kind === "missing_environment");
    expect(env).toHaveLength(1);
    expect(env[0]?.ingredientId).toBe("ing-b");
    expect(env[0]?.severity).toBe("warning");
  });

  it("flagger miljøhullet også når alle ingrediensene har klimatall uten økotoksisitet (#801)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredient(id, "Gulrot")),
      },
      evidence: {
        nutritionFor: () => Promise.resolve([]),
        environmentFor: (id) => Promise.resolve([envEvidence(id)]),
        welfareFor: () => Promise.resolve([]),
      },
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    await runReviewStep(candidate(), recipe(), [score(0.9)], explanation, client, s);

    const env = (issues.get("cand-1") ?? []).filter((i) => i.kind === "missing_environment");
    expect(env.map((i) => i.ingredientId)).toEqual(recipe().ingredients.map((l) => l.ingredientId));
  });

  it("et kildedyr som bare finnes i databasen gir velferd i både skår og vurdering (ingen falsk missing_welfare)", async () => {
    // `ing-kjernemelk` er et utkast som IKKE er i kildedyr-seedet; kildedyret (melkeku) finnes bare i DB.
    const kjernemelk = Ingredient.parse({
      id: "ing-kjernemelk",
      canonicalName: "Kjernemelk",
      slug: "kjernemelk",
      category: "meieri",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const kcal = EvidenceItem.parse({
      id: "ev-km-kcal",
      subjectType: "ingredient",
      subjectId: "ing-kjernemelk",
      claim: "kcal=40",
      dimension: "health",
      value: 40,
      valueUnit: "kcal",
      valueBasis: "per_100g",
      source: { id: "srcmeta-test", sourceType: "database", title: "T", retrievedAt: TS },
      confidence: 0.9,
      retrievedAt: TS,
    });
    const dairyRecipe = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-kjernemelk",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
      ],
    });
    const run = async (withDb: boolean) => {
      const saved = { candidates: [] as RecipeCandidate[] };
      const issues = new Map<string, ReviewIssue[]>();
      const s = storesWithIngredients(saved, issues, {
        ingredients: {
          listCanonical: () => Promise.resolve([]),
          saveDraft: () => Promise.resolve(),
          getById: (id) => Promise.resolve(id === "ing-kjernemelk" ? kjernemelk : undefined),
        },
        evidence: {
          nutritionFor: (id) => Promise.resolve(id === "ing-kjernemelk" ? [kcal] : []),
          environmentFor: () => Promise.resolve([]),
          welfareFor: () => Promise.resolve([]),
        },
        ...(withDb
          ? {
              welfareSources: {
                list: () =>
                  Promise.resolve([
                    {
                      ingredientId: "ing-kjernemelk",
                      sourceAnimal: "melkeku" as const,
                      rationale: "kumelkprodukt (test)",
                    },
                  ]),
              },
            }
          : {}),
      });
      const scored = await runScoreStep(
        RecipeCandidate.parse({ ...candidate(), status: "evidence_gathered" }),
        dairyRecipe,
        s,
      );
      const client: ModelClient = createStubModelClient(() => PASS);
      await runReviewStep(candidate(), dairyRecipe, [score(0.9)], explanation, client, s);
      return {
        // Uten kildedyr låner retten skåren (#756); med kildedyr er den ingrediensens egen.
        ownWelfare:
          scored.data?.result.welfare.assessed === true && !scored.data.result.welfare.gap,
        missingWelfare: (issues.get("cand-1") ?? []).filter((i) => i.kind === "missing_welfare"),
      };
    };

    const without = await run(false);
    expect(without.ownWelfare).toBe(false);
    expect(without.missingWelfare).toHaveLength(1);

    const withDb = await run(true);
    expect(withDb.ownWelfare).toBe(true);
    expect(withDb.missingWelfare).toHaveLength(0);
  });

  it("flagger IKKE missing_environment når ingen linje har miljøbevis (kilde ikke aktiv ⇒ ingen flom)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const ingredients = new Map([["ing-a", ingredient("ing-a", "Gulrot")]]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    const recipeOneLine = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-a",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
      ],
    });
    await runReviewStep(candidate(), recipeOneLine, [score(0.9)], explanation, client, s);

    expect((issues.get("cand-1") ?? []).some((i) => i.kind === "missing_environment")).toBe(false);
  });

  it("flagger composite_ingredient når en ingrediens deler tittel med en kjent oppskrift", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const ingredients = new Map([["ing-pesto", ingredient("ing-pesto", "Pesto")]]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
      corpus: {
        hasFingerprint: () => Promise.resolve(false),
        findComparableRecipes: () =>
          Promise.resolve([{ recipeId: "recipe-pesto", title: "Pesto", ingredientNames: [] }]),
      },
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    const recipeWithComposite = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-pesto",
          displayQuantity: 50,
          displayUnit: "g",
          canonicalQuantity: 50,
          canonicalUnit: "g",
        },
      ],
    });
    await runReviewStep(candidate(), recipeWithComposite, [score(0.9)], explanation, client, s);

    const composite = (issues.get("cand-1") ?? []).filter((i) => i.kind === "composite_ingredient");
    expect(composite).toHaveLength(1);
    expect(composite[0]?.ingredientId).toBe("ing-pesto");
    expect(composite[0]?.context?.matchedRecipeTitle).toBe("Pesto");
  });

  it("en linje koblet til en underoppskrift vurderes på råvarene der, ikke på plassholderen (#758, #748)", async () => {
    const review = async (basil: Partial<Ingredient>) => {
      const issues = new Map<string, ReviewIssue[]>();
      const ingredients = new Map([
        ["ing-a", ingredient("ing-a", "Pasta")],
        ["ing-pesto", ingredient("ing-pesto", "Pesto")],
        ["ing-basilikum", { ...ingredient("ing-basilikum", "Basilikum"), ...basil }],
      ]);
      const volume = (ingredientId: string, quantity: number) => ({
        ingredientId,
        displayQuantity: quantity,
        displayUnit: "ml",
        canonicalQuantity: quantity,
        canonicalUnit: "ml",
      });
      const pesto = Recipe.parse({
        ...recipe(),
        id: "recipe-pesto",
        title: "Pesto",
        slug: "pesto",
        ingredients: [volume("ing-basilikum", 100)],
      });
      await runReviewStep(
        candidate(),
        Recipe.parse({
          ...recipe(),
          ingredients: [
            { ...recipe().ingredients[0], ingredientId: "ing-a" },
            { ...volume("ing-pesto", 30), subRecipeId: pesto.id },
          ],
        }),
        [score(0.8)],
        explanation,
        createStubModelClient(() => PASS),
        storesWithIngredients({ candidates: [] }, issues, {
          ingredients: {
            listCanonical: () => Promise.resolve([]),
            saveDraft: () => Promise.resolve(),
            getById: (id) => Promise.resolve(ingredients.get(id)),
          },
          corpus: {
            hasFingerprint: () => Promise.resolve(false),
            findComparableRecipes: () =>
              Promise.resolve([{ recipeId: pesto.id, title: pesto.title, ingredientNames: [] }]),
            getRecipeById: (id) => Promise.resolve(id === pesto.id ? pesto : undefined),
          },
        }),
      );
      return (issues.get("cand-1") ?? []).filter((issue) => issue.linePosition === 1);
    };
    expect(await review({ densityGramPerMl: 0.5 })).toEqual([]);
    const missing = await review({});
    expect(missing.map((issue) => issue.kind)).toEqual(["missing_weight"]);
    expect(missing[0]?.explanation).toContain("«Basilikum» i underoppskriften «Pesto»");
  });

  it("ingen kcal-advarsel når kaloriene er lånt og resten er «etter smak» (#750)", async () => {
    // Pasta med spinat: pastaen låner næring, og salt er «etter smak». Helseskåren har alt med.
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const ingredients = new Map([
      ["ing-pasta-test", ingredient("ing-pasta-test", "Pasta")],
      ["ing-salt", ingredient("ing-salt", "Salt")],
    ]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
      evidence: {
        nutritionFor: (id) =>
          Promise.resolve(id === "ing-utlaner" ? [kcalEvidence("ing-utlaner")] : []),
        environmentFor: () => Promise.resolve([]),
        welfareFor: () => Promise.resolve([]),
      },
      dataBorrows: {
        list: () =>
          Promise.resolve([
            {
              ingredientId: "ing-pasta-test",
              nutritionFromId: "ing-utlaner",
              rationale: "samme vare (test)",
            },
          ]),
      },
    });
    const pasta = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-pasta-test",
          displayQuantity: 500,
          displayUnit: "g",
          canonicalQuantity: 500,
          canonicalUnit: "g",
        },
        { ingredientId: "ing-salt", unspecifiedQuantity: true },
      ],
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    await runReviewStep(candidate(), pasta, [score(0.9)], explanation, client, s);
    expect((issues.get("cand-1") ?? []).map((i) => i.kind)).not.toContain("missing_kcal_scaling");
  });

  it("ingen kcal-advarsel for det som mangler næring når den er «ikke aktuelt» (#884)", async () => {
    // 80 g av 100 g har kalorier. Under dekningskravet på 90 % til de siste 20 er avklart.
    const ingredients = new Map([
      ["ing-mat", ingredient("ing-mat", "Pasta")],
      ["ing-kulor", ingredient("ing-kulor", "Sukkerkulør")],
    ]);
    const grams = (ingredientId: string, quantity: number) => ({
      ingredientId,
      displayQuantity: quantity,
      displayUnit: "g",
      canonicalQuantity: quantity,
      canonicalUnit: "g",
    });
    const kinds = async (closedGaps?: ReadonlySet<string>) => {
      const issues = new Map<string, ReviewIssue[]>();
      const s = storesWithIngredients({ candidates: [] }, issues, {
        closedGaps,
        ingredients: {
          listCanonical: () => Promise.resolve([]),
          saveDraft: () => Promise.resolve(),
          getById: (id) => Promise.resolve(ingredients.get(id)),
        },
        evidence: {
          nutritionFor: (id) => Promise.resolve(id === "ing-mat" ? [kcalEvidence("ing-mat")] : []),
          environmentFor: () => Promise.resolve([]),
          welfareFor: () => Promise.resolve([]),
        },
      });
      const dish = Recipe.parse({
        ...recipe(),
        ingredients: [grams("ing-mat", 80), grams("ing-kulor", 20)],
      });
      const client: ModelClient = createStubModelClient(() => PASS);
      await runReviewStep(candidate(), dish, [score(0.9)], explanation, client, s);
      return (issues.get("cand-1") ?? []).map((issue) => issue.kind);
    };
    expect(await kinds()).toContain("missing_kcal_scaling");
    expect(await kinds(new Set([gapDimensionKey("ing-kulor", "nutrition")]))).not.toContain(
      "missing_kcal_scaling",
    );
  });

  it("en saus over 1 ss mangler næring selv om den er «ikke aktuelt» (#938)", async () => {
    const sauce = {
      ...ingredient("ing-x", "Chilisaus"),
      category: "sauser_smakstilsetninger" as const,
    };
    const kinds = async (ml: number) => {
      const issues = new Map<string, ReviewIssue[]>();
      const s = storesWithIngredients({ candidates: [] }, issues, {
        closedGaps: new Set([gapDimensionKey("ing-x", "nutrition")]),
        ingredients: {
          listCanonical: () => Promise.resolve([]),
          saveDraft: () => Promise.resolve(),
          getById: (id) => Promise.resolve(id === "ing-x" ? sauce : ingredient("ing-mat", "Pasta")),
        },
        evidence: {
          nutritionFor: (id) => Promise.resolve(id === "ing-mat" ? [kcalEvidence("ing-mat")] : []),
          environmentFor: () => Promise.resolve([]),
          welfareFor: () => Promise.resolve([]),
        },
      });
      const line = (ingredientId: string, quantity: number, unit: string) => ({
        ingredientId,
        displayQuantity: quantity,
        displayUnit: unit,
        canonicalQuantity: quantity,
        canonicalUnit: unit,
      });
      const dish = Recipe.parse({
        ...recipe(),
        ingredients: [line("ing-mat", 300, "g"), line("ing-x", ml, "ml")],
      });
      const client: ModelClient = createStubModelClient(() => PASS);
      await runReviewStep(candidate(), dish, [score(0.9)], explanation, client, s);
      return (issues.get("cand-1") ?? []).map((issue) => issue.kind);
    };
    expect(await kinds(5)).not.toContain("missing_nutrition");
    expect(await kinds(50)).toContain("missing_nutrition");
  });

  it("flagger missing_kcal_scaling når kcal-bevis KUN finnes på en masse-uløst linje (Codex P2)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    // Ingrediens uten tetthet ⇒ en ml-linje får ikke løst masse, men har kcal-bevis. Da gir
    // estimateRecipeNutrientsPerServing ingen energyPerServing.kcal, og flagget MÅ utledes fra rå bevis.
    const ingredients = new Map([["ing-olje", ingredient("ing-olje", "Olivenolje")]]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
      evidence: {
        nutritionFor: (id) => Promise.resolve(id === "ing-olje" ? [kcalEvidence("ing-olje")] : []),
        environmentFor: () => Promise.resolve([]),
        welfareFor: () => Promise.resolve([]),
      },
    });
    const recipeMlNoDensity = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-olje",
          displayQuantity: 30,
          displayUnit: "ml",
          canonicalQuantity: 30,
          canonicalUnit: "ml",
        },
      ],
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    await runReviewStep(candidate(), recipeMlNoDensity, [score(0.9)], explanation, client, s);

    const kcal = (issues.get("cand-1") ?? []).filter((i) => i.kind === "missing_kcal_scaling");
    expect(kcal).toHaveLength(1);
    expect(kcal[0]?.subjectType).toBe("recipe_candidate");
    expect(kcal[0]?.severity).toBe("warning");
  });

  it("flagger uncertain_ingredient_match (blocker) når en linje ble matchet med lav confidence (ADR 0118)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const ingredients = new Map([["ing-x", ingredient("ing-x", "Løk")]]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
      canonicalizations: {
        listFor: () =>
          Promise.resolve([
            {
              linePosition: 0,
              ingredientId: "ing-x",
              decision: "match_existing" as const,
              mergeConfidence: 0.72,
              mergeReason: "Trolig samme råvare, men usikker.",
              reviewFlags: ["Ulikt statenavn"],
            },
          ]),
      },
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    // Ellers publiserbar (pass + høy confidence) – usikker-match-blockeren holder den tilbake.
    const result = await runReviewStep(candidate(), recipe(), [score(0.9)], explanation, client, s);

    const uncertain = (issues.get("cand-1") ?? []).filter(
      (i) => i.kind === "uncertain_ingredient_match",
    );
    expect(uncertain).toHaveLength(1);
    expect(uncertain[0]?.ingredientId).toBe("ing-x");
    expect(uncertain[0]?.severity).toBe("blocker");
    expect(uncertain[0]?.context?.mergeConfidence).toBe(0.72);
    expect(uncertain[0]?.context?.reviewFlags).toEqual(["Ulikt statenavn"]);
    // Blockeren holder kandidaten til needs_review (så choose_match er tilgjengelig).
    expect(result.candidate.status).toBe("needs_review");
    expect(result.data?.decision.blockers.join(" ")).toContain("Usikker");
  });

  it("spør ikke igjen om en bekreftet kobling, før ingrediensen eventuelt endres (#713)", async () => {
    const uncertainAfterRun = async (confirmedIngredientId: string) => {
      const issues = new Map<string, ReviewIssue[]>();
      const ingredients = new Map([["ing-x", ingredient("ing-x", "Løk")]]);
      const s = storesWithIngredients({ candidates: [] as RecipeCandidate[] }, issues, {
        ingredients: {
          listCanonical: () => Promise.resolve([]),
          saveDraft: () => Promise.resolve(),
          getById: (id) => Promise.resolve(ingredients.get(id)),
        },
        canonicalizations: {
          listFor: () =>
            Promise.resolve([
              {
                linePosition: 0,
                ingredientId: "ing-x",
                decision: "match_existing" as const,
                mergeConfidence: 0.72,
                mergeReason: "Usikker.",
                reviewFlags: [],
              },
            ]),
        },
      });
      const base = recipe();
      const confirmed = Recipe.parse({
        ...base,
        ingredients: base.ingredients.map((line) => ({ ...line, confirmedIngredientId })),
      });
      const client: ModelClient = createStubModelClient(() => PASS);
      const result = await runReviewStep(
        candidate(),
        confirmed,
        [score(0.9)],
        explanation,
        client,
        s,
      );
      return {
        published: result.data?.published,
        uncertain: (issues.get("cand-1") ?? []).some(
          (issue) => issue.kind === "uncertain_ingredient_match",
        ),
      };
    };
    expect(await uncertainAfterRun("ing-x")).toEqual({ published: true, uncertain: false });
    expect(await uncertainAfterRun("ing-y")).toEqual({ published: false, uncertain: true });
  });

  it("flagger IKKE uncertain_ingredient_match når matchen var trygg (confidence over terskel)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const ingredients = new Map([["ing-x", ingredient("ing-x", "Løk")]]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
      canonicalizations: {
        listFor: () =>
          Promise.resolve([
            {
              linePosition: 0,
              ingredientId: "ing-x",
              decision: "match_existing" as const,
              mergeConfidence: 0.95,
              mergeReason: "Sikker match.",
              reviewFlags: [],
            },
          ]),
      },
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    const result = await runReviewStep(candidate(), recipe(), [score(0.9)], explanation, client, s);

    expect((issues.get("cand-1") ?? []).some((i) => i.kind === "uncertain_ingredient_match")).toBe(
      false,
    );
    expect(result.data?.published).toBe(true);
  });

  it("attribuerer usikker match per LINJE når to linjer deler kanonisk ingrediens med ulik confidence (Codex P1)", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const issues = new Map<string, ReviewIssue[]>();
    const ingredients = new Map([["ing-x", ingredient("ing-x", "Løk")]]);
    const s = storesWithIngredients(saved, issues, {
      ingredients: {
        listCanonical: () => Promise.resolve([]),
        saveDraft: () => Promise.resolve(),
        getById: (id) => Promise.resolve(ingredients.get(id)),
      },
      // To kildeingredienser matchet SAMME kanoniske «ing-x», men med ulik confidence: bare linje 0
      // (0,72) skal flagges, IKKE linje 1 (0,95). En id-nøklet collapse ville skjult/over-blokkert.
      canonicalizations: {
        listFor: () =>
          Promise.resolve([
            {
              linePosition: 0,
              ingredientId: "ing-x",
              decision: "match_existing" as const,
              mergeConfidence: 0.72,
              mergeReason: "Usikker.",
              reviewFlags: [],
            },
            {
              linePosition: 1,
              ingredientId: "ing-x",
              decision: "match_existing" as const,
              mergeConfidence: 0.95,
              mergeReason: "Sikker.",
              reviewFlags: [],
            },
          ]),
      },
    });
    const recipeTwoSameId = Recipe.parse({
      ...recipe(),
      ingredients: [
        {
          ingredientId: "ing-x",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
        {
          ingredientId: "ing-x",
          displayQuantity: 50,
          displayUnit: "g",
          canonicalQuantity: 50,
          canonicalUnit: "g",
        },
      ],
    });
    const client: ModelClient = createStubModelClient(() => PASS);
    await runReviewStep(candidate(), recipeTwoSameId, [score(0.9)], explanation, client, s);

    const uncertain = (issues.get("cand-1") ?? []).filter(
      (i) => i.kind === "uncertain_ingredient_match",
    );
    expect(uncertain).toHaveLength(1);
    expect(uncertain[0]?.linePosition).toBe(0);
  });

  it("ugyldig skeptiker-svar ⇒ halted uten å avansere", async () => {
    const saved = { candidates: [] as RecipeCandidate[] };
    const client: ModelClient = createStubModelClient(() => JSON.stringify({ status: "ugyldig" }));
    const result = await runReviewStep(
      candidate(),
      recipe(),
      [score(0.9)],
      explanation,
      client,
      stores(saved),
    );

    expect(result.outcome).toBe("halted");
    expect(result.candidate.status).toBe("equipped");
    expect(result.data).toBeUndefined();
  });
});

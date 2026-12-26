import { describe, expect, it } from "vitest";
import {
  EvidenceItem,
  Ingredient,
  Recipe,
  RecipeCandidate,
  type RejectedCandidate,
} from "@etisk-mat/domain";
import { buildPipelineDbOverlay, withDbOverlay } from "./dbOverlay";
import { createFilePipelineStores } from "./fileStores";
import { runScoreStep } from "./steps";
import type { PipelineStores } from "./steps";

const TS = "2026-06-13T00:00:00.000Z";

/** En ingrediens med både helse- og miljøbevis kalibrert for å gi svært lav etikkskår. */
function badIngredient(): { ingredient: Ingredient; evidence: EvidenceItem[] } {
  const source = {
    id: "srcmeta-test",
    sourceType: "database" as const,
    title: "Testkilde",
    retrievedAt: TS,
  };
  const ingredient = Ingredient.parse({
    id: "ing-test-bad",
    canonicalName: "Testråvare",
    slug: "test-bad",
    category: "grønnsak",
    evidenceIds: [],
    status: "needs_review",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
  const ev = (
    id: string,
    unit: string,
    value: number,
    dimension: "health" | "environment",
    basis: "per_100g" | "per_kg",
  ) =>
    EvidenceItem.parse({
      id,
      subjectType: "ingredient",
      subjectId: "ing-test-bad",
      claim: `${unit}=${value}`,
      dimension,
      value,
      valueUnit: unit,
      valueBasis: basis,
      source,
      confidence: 0.9,
      retrievedAt: TS,
    });
  // Helse: høy belastning (salt/sukker/mettet), null gunstige → lav helseskår.
  // Miljø: ekstremt høyt klimagassutslipp → lav miljøskår. Sammen ⇒ etikk under terskelen.
  const evidence = [
    ev("ev-h-fiber", "g_fiber", 0, "health", "per_100g"),
    ev("ev-h-protein", "g_protein", 0, "health", "per_100g"),
    ev("ev-h-salt", "g_salt", 90, "health", "per_100g"),
    ev("ev-h-sugar", "g_sugar", 90, "health", "per_100g"),
    ev("ev-h-satfat", "g_saturated_fat", 90, "health", "per_100g"),
    ev("ev-e-climate", "kg_co2e", 100000, "environment", "per_kg"),
    ev("ev-e-land", "m2_land", 100000, "environment", "per_kg"),
    ev("ev-e-ecotox", "ctue_ecotox", 100000, "environment", "per_kg"),
    ev("ev-e-water", "l_water_scarcity", 1000000, "environment", "per_kg"),
  ];
  return { ingredient, evidence };
}

/**
 * Som `badIngredient`, men en ANIMALSK råvare med katastrofal velferd + kcal. Etter ADR 0175 gir en
 * plantebasert rett alltid dyrevelferd 100 (som løfter etikken), så etikk-forkastningsgaten (< 10) biter
 * i praksis bare animalske retter med dårlig velferd. Denne fixturen gir en slik rett.
 */
function badAnimalIngredient(): { ingredient: Ingredient; evidence: EvidenceItem[] } {
  const source = {
    id: "srcmeta-test",
    sourceType: "database" as const,
    title: "Testkilde",
    retrievedAt: TS,
  };
  const base = badIngredient();
  const ingredient: Ingredient = { ...base.ingredient, category: "kjøtt" };
  const extra = [
    EvidenceItem.parse({
      id: "ev-h-kcal",
      subjectType: "ingredient",
      subjectId: "ing-test-bad",
      claim: "kcal=300",
      dimension: "health",
      value: 300,
      valueUnit: "kcal",
      valueBasis: "per_100g",
      source,
      confidence: 0.9,
      retrievedAt: TS,
    }),
    EvidenceItem.parse({
      id: "ev-w-slaughter",
      subjectType: "ingredient",
      subjectId: "ing-test-bad",
      claim: "wq_slaughter=1",
      dimension: "welfare",
      value: 1,
      valueUnit: "wq_slaughter",
      valueBasis: "absolute",
      source,
      confidence: 0.9,
      retrievedAt: TS,
    }),
  ];
  return { ingredient, evidence: [...base.evidence, ...extra] };
}

function stores(
  ingredient: Ingredient,
  evidence: EvidenceItem[],
  saved: { candidates: RecipeCandidate[]; rejected: RejectedCandidate[] },
): PipelineStores {
  let idCounter = 0;
  return {
    candidates: { save: (c) => (saved.candidates.push(c), Promise.resolve()) },
    rejected: {
      existsByFingerprint: () => Promise.resolve(false),
      save: (r) => (saved.rejected.push(r), Promise.resolve()),
    },
    corpus: {
      hasFingerprint: () => Promise.resolve(false),
      findComparableRecipes: () => Promise.resolve([]),
    },
    ingredients: {
      listCanonical: () => Promise.resolve([]),
      saveDraft: () => Promise.resolve(),
      getById: (id) => Promise.resolve(id === ingredient.id ? ingredient : undefined),
    },
    evidence: {
      nutritionFor: (id) =>
        Promise.resolve(
          id === ingredient.id ? evidence.filter((e) => e.dimension === "health") : [],
        ),
      environmentFor: (id) =>
        Promise.resolve(
          id === ingredient.id ? evidence.filter((e) => e.dimension === "environment") : [],
        ),
      welfareFor: (id) =>
        Promise.resolve(
          id === ingredient.id ? evidence.filter((e) => e.dimension === "welfare") : [],
        ),
    },
    now: () => new Date(TS),
    createId: () => `run-${(idCounter += 1)}`,
  };
}

function candidate(): RecipeCandidate {
  return RecipeCandidate.parse({
    id: "cand-1",
    status: "evidence_gathered",
    sourceRecordId: "src-test",
    sourceUrl: "https://www.example.com/x",
    fingerprint: "url:example.com/x",
    recipeId: "recipe-test-bad",
    provenanceRunIds: ["a", "b", "c", "d"],
    discoveredAt: TS,
    statusChangedAt: TS,
  });
}

function recipe(): Recipe {
  return Recipe.parse({
    id: "recipe-test-bad",
    title: "Testrett",
    slug: "testrett",
    servings: 2,
    ingredients: [
      {
        ingredientId: "ing-test-bad",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      },
    ],
    steps: ["Bland alt."],
    source: { id: "srcmeta-test", sourceType: "database", title: "Testkilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  });
}

describe("runScoreStep", () => {
  it("etikk-forkastning går gjennom scored → rejected (gyldig overgang, Codex P2)", async () => {
    const { ingredient, evidence } = badAnimalIngredient();
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const result = await runScoreStep(candidate(), recipe(), stores(ingredient, evidence, saved));

    // Kalibreringssjekk: etikk MÅTTE faktisk være under terskelen for at testen er meningsfull.
    expect(result.data?.result.ethics?.value).toBeLessThan(10);
    expect(result.outcome).toBe("rejected");
    expect(result.candidate.status).toBe("rejected");
    // Gikk innom `scored` underveis (gyldig statusmaskin-sti), uten å kaste.
    expect(saved.candidates.map((c) => c.status)).toEqual(["scored", "rejected"]);
    expect(saved.rejected[0]?.reason).toBe("ethics_below_threshold");
    expect(saved.rejected[0]?.formulaVersion).toBeDefined();
  });

  it("miljøbevis (environmentFor) gir miljø- og etikkskår, ikke bare helse (ADR 0069)", async () => {
    const { ingredient, evidence } = badIngredient(); // har både health- og environment-bevis
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const result = await runScoreStep(candidate(), recipe(), stores(ingredient, evidence, saved));
    // Miljøskåren beregnes nå fordi environmentFor mater inn miljøbevis (per_kg).
    expect(result.data?.result.environment).not.toBeNull();
    expect(result.data?.result.environment?.confidence ?? 0).toBeGreaterThan(0);
    // Etikk beregnes fra helse + miljø.
    expect(result.data?.result.ethics).not.toBeNull();
  });

  it("avskogingsrisikoen for smør teller når databasen har fylt klima (bananbrød, #764)", async () => {
    // Smørets tre AGRIBALYSE-tall, slik agentkøen lagret dem 26.12.2026.
    const fromDb = (unit: string, value: number) =>
      EvidenceItem.parse({
        id: `db-${unit}`,
        subjectType: "ingredient",
        subjectId: "ing-mvt-smor",
        claim: `${unit}=${value}`,
        dimension: "environment",
        value,
        valueUnit: unit,
        valueBasis: "per_kg",
        source: { id: "srcm-test", sourceType: "database", title: "AGRIBALYSE", retrievedAt: TS },
        confidence: 0.6,
        retrievedAt: TS,
      });
    const overlay = buildPipelineDbOverlay(
      {
        welfareSources: [],
        dataBorrows: [],
        adminEvidence: [
          fromDb("kg_co2e", 7.88),
          fromDb("ctue_ecotox", 99.9),
          fromDb("l_water_scarcity", 859),
        ],
        nutritionSnapshots: [],
        priceSnapshots: [],
        displayOverrides: [],
        deletedIngredients: [],
        notApplicableGaps: [],
      },
      ["ing-mvt-smor", "ing-mvt-hvetemel"],
    );
    // De ekte filbevisene; mappen finnes ikke, så ingenting leses fra eller skrives til data/pipeline.
    const files = {
      ...createFilePipelineStores("/finnes-ikke/pipeline", { now: () => new Date(TS) }),
      candidates: { save: () => Promise.resolve() },
    };
    const line = (ingredientId: string, grams: number) => ({
      ingredientId,
      displayQuantity: grams,
      displayUnit: "g",
      canonicalQuantity: grams,
      canonicalUnit: "g",
    });
    const result = await runScoreStep(
      candidate(),
      Recipe.parse({
        ...recipe(),
        ingredients: [line("ing-mvt-hvetemel", 250), line("ing-mvt-smor", 113)],
      }),
      withDbOverlay(files, overlay),
    );
    const deforestation = result.data?.result.environment?.explanation.factors.find(
      (factor) => factor.label === "Biodiversitet og avskoging",
    );
    // Regnet for hånd: hvetemel 80 og smør 55 (DeDuCE), (250 × 80 + 113 × 55) ÷ 363 = 72,218.
    // Uten smørets avskogingsrisiko ble det 80.
    expect(deforestation?.value).toBeCloseTo(72.218, 2);
    expect(deforestation?.evidenceIds).toContain("ev-deduce-bio-ing-mvt-smor");
  });

  it("normal sak avanserer evidence_gathered → scored", async () => {
    const { ingredient, evidence } = badIngredient();
    // Fjern miljøbevis ⇒ etikk kan ikke beregnes ⇒ ingen forkastning, bare scored.
    const healthOnly = evidence.filter((e) => e.dimension === "health");
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const result = await runScoreStep(candidate(), recipe(), stores(ingredient, healthOnly, saved));

    expect(result.outcome).toBe("advanced");
    expect(result.candidate.status).toBe("scored");
    expect(saved.rejected).toHaveLength(0);
  });

  it("datalån (ADR 0130): en ml-målt limesaft-linje får tetthet + næring lånt fra sitronsaft", async () => {
    // Limesaft (utkast uten egen tetthet/næring) i en ml-linje ville uten lånet gitt uløst masse og
    // ingen helseprofil. Sitronsaft (utlåner) har tetthet + helsebevis i storen; lånet skal gjøre at
    // mass-/helseskåringen i worker-pipelinen får data – på linje med web-laget.
    const lender = Ingredient.parse({
      id: "ing-mvt-sitronsaft",
      canonicalName: "Sitronsaft",
      slug: "sitronsaft",
      category: "frukt",
      densityGramPerMl: 1.0,
      evidenceIds: [],
      status: "needs_review",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const borrower = Ingredient.parse({
      id: "ing-limesaft",
      canonicalName: "Limesaft",
      slug: "limesaft",
      category: "frukt",
      evidenceIds: [],
      status: "draft",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const source = {
      id: "srcmeta-test",
      sourceType: "database" as const,
      title: "T",
      retrievedAt: TS,
    };
    const lenderHealth = ["g_fiber", "g_protein", "g_salt", "g_sugar", "g_saturated_fat"].map(
      (u, i) =>
        EvidenceItem.parse({
          id: `ev-s-${i}`,
          subjectType: "ingredient",
          subjectId: "ing-mvt-sitronsaft",
          claim: `${u}=1`,
          dimension: "health",
          value: 1,
          valueUnit: u,
          valueBasis: "per_100g",
          source,
          confidence: 0.85,
          retrievedAt: TS,
        }),
    );
    const byId = new Map([
      [lender.id, lender],
      [borrower.id, borrower],
    ]);
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const base = stores(borrower, [], saved);
    const store: PipelineStores = {
      ...base,
      ingredients: { ...base.ingredients, getById: (id) => Promise.resolve(byId.get(id)) },
      evidence: {
        ...base.evidence,
        nutritionFor: (id) => Promise.resolve(id === "ing-mvt-sitronsaft" ? lenderHealth : []),
      },
    };
    const limeRecipe = Recipe.parse({
      id: "recipe-test-bad",
      title: "Limerett",
      slug: "limerett",
      servings: 1,
      ingredients: [
        {
          ingredientId: "ing-limesaft",
          displayQuantity: 100,
          displayUnit: "ml",
          canonicalQuantity: 100,
          canonicalUnit: "ml",
        },
      ],
      steps: ["Hell i."],
      source,
      createdAt: TS,
      updatedAt: TS,
    });
    const result = await runScoreStep(candidate(), limeRecipe, store);
    // Helseskåren bygger på lånt næring – uten lånet (uløst ml-masse + ingen bevis) hadde den vært tom.
    expect(result.data?.result.health).not.toBeNull();
    expect(result.data?.result.health?.explanation.evidenceIds.length ?? 0).toBeGreaterThan(0);
  });

  it("DB-datalån (ADR 0131): et lån fra `dataBorrows`-storen gir lånt næring/tetthet i skåringen", async () => {
    // Låntaker som IKKE finnes i kode-seedet – lånet kommer kun fra den injiserte `dataBorrows`-storen.
    const lender = Ingredient.parse({
      id: "ing-mvt-sitronsaft",
      canonicalName: "Sitronsaft",
      slug: "sitronsaft",
      category: "frukt",
      densityGramPerMl: 1.0,
      evidenceIds: [],
      status: "needs_review",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const borrower = Ingredient.parse({
      id: "ing-db-borrower",
      canonicalName: "DB-låntaker",
      slug: "db-laantaker",
      category: "frukt",
      evidenceIds: [],
      status: "draft",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const source = {
      id: "srcmeta-test",
      sourceType: "database" as const,
      title: "T",
      retrievedAt: TS,
    };
    const lenderHealth = ["g_fiber", "g_protein", "g_salt", "g_sugar", "g_saturated_fat"].map(
      (u, i) =>
        EvidenceItem.parse({
          id: `ev-db-${i}`,
          subjectType: "ingredient",
          subjectId: "ing-mvt-sitronsaft",
          claim: `${u}=1`,
          dimension: "health",
          value: 1,
          valueUnit: u,
          valueBasis: "per_100g",
          source,
          confidence: 0.85,
          retrievedAt: TS,
        }),
    );
    const byId = new Map([
      [lender.id, lender],
      [borrower.id, borrower],
    ]);
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const base = stores(borrower, [], saved);
    const dbBorrow = {
      ingredientId: "ing-db-borrower",
      nutritionFromId: "ing-mvt-sitronsaft",
      densityFromId: "ing-mvt-sitronsaft",
      rationale: "DB-lån (test)",
    };
    const withoutStore: PipelineStores = {
      ...base,
      ingredients: { ...base.ingredients, getById: (id) => Promise.resolve(byId.get(id)) },
      evidence: {
        ...base.evidence,
        nutritionFor: (id) => Promise.resolve(id === "ing-mvt-sitronsaft" ? lenderHealth : []),
      },
    };
    const withStore: PipelineStores = {
      ...withoutStore,
      dataBorrows: { list: () => Promise.resolve([dbBorrow]) },
    };
    const dbRecipe = Recipe.parse({
      id: "recipe-test-bad",
      title: "DB-lånerett",
      slug: "db-laanerett",
      servings: 1,
      ingredients: [
        {
          ingredientId: "ing-db-borrower",
          displayQuantity: 100,
          displayUnit: "ml",
          canonicalQuantity: 100,
          canonicalUnit: "ml",
        },
      ],
      steps: ["Hell i."],
      source,
      createdAt: TS,
      updatedAt: TS,
    });

    // Uten storen: ingen lån (ikke i seed) ⇒ uløst ml-masse + ingen næring ⇒ tom helseskår.
    const without = await runScoreStep(candidate(), dbRecipe, withoutStore);
    expect(without.data?.result.health?.explanation.evidenceIds.length ?? 0).toBe(0);

    // Med storen: DB-lånet gir lånt tetthet + næring ⇒ helseskåren bygger på lånte bevis.
    const withIt = await runScoreStep(candidate(), dbRecipe, withStore);
    expect(withIt.data?.result.health).not.toBeNull();
    expect(withIt.data?.result.health?.explanation.evidenceIds.length ?? 0).toBeGreaterThan(0);
  });

  it("DB-datalån: en feilende `dataBorrows`-store stopper ikke skåringen (faller tilbake til seed)", async () => {
    const { ingredient, evidence } = badIngredient();
    const healthOnly = evidence.filter((e) => e.dimension === "health");
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const base = stores(ingredient, healthOnly, saved);
    const store: PipelineStores = {
      ...base,
      dataBorrows: { list: () => Promise.reject(new Error("forbigående DB-feil")) },
    };
    // Skal ikke kaste – degraderer til kode-seedet og skårer som normalt.
    const result = await runScoreStep(candidate(), recipe(), store);
    expect(result.outcome).toBe("advanced");
    expect(result.candidate.status).toBe("scored");
  });

  it("DB-kildedyr (ADR 0131-speil): et kildedyr fra `welfareSources`-storen gir velferdsskår", async () => {
    // `ing-kjernemelk` (meieri) er et publisert UTKAST (ikke `ing-mvt-*`) som IKKE finnes i kildedyr-
    // seedet ⇒ uten klassifisering er velferden lånt (#756). Et DB-kildedyr (melkeku) skal gi
    // rubrikkbevis så velferd vurderes – også for utkast-id-er (Codex P2-paritet med web-laget).
    const kjernemelk = Ingredient.parse({
      id: "ing-kjernemelk",
      canonicalName: "Kjernemelk",
      slug: "kjernemelk",
      category: "meieri",
      evidenceIds: [],
      status: "draft",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const source = {
      id: "srcmeta-test",
      sourceType: "database" as const,
      title: "T",
      retrievedAt: TS,
    };
    // Kalorigrunnlag: `welfare-recipe@2.0.0` krever kcal for animalske linjer (ellers «Ikke vurdert»).
    const kcalEv = EvidenceItem.parse({
      id: "ev-km-kcal",
      subjectType: "ingredient",
      subjectId: "ing-kjernemelk",
      claim: "kcal=40",
      dimension: "health",
      value: 40,
      valueUnit: "kcal",
      valueBasis: "per_100g",
      source,
      confidence: 0.9,
      retrievedAt: TS,
    });
    const base = stores(kjernemelk, [kcalEv], saved);
    const dairyRecipe = Recipe.parse({
      id: "recipe-test-bad",
      title: "Kjernemelkrett",
      slug: "kjernemelkrett",
      servings: 1,
      ingredients: [
        {
          ingredientId: "ing-kjernemelk",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
      ],
      steps: ["Hell i."],
      source,
      createdAt: TS,
      updatedAt: TS,
    });
    const withStore: PipelineStores = {
      ...base,
      welfareSources: {
        list: () =>
          Promise.resolve([
            {
              ingredientId: "ing-kjernemelk",
              sourceAnimal: "melkeku",
              rationale: "kumelkprodukt (test)",
            },
          ]),
      },
    };

    // Uten storen: ikke i kildedyr-seedet ⇒ skåren er lånt (#756).
    const without = await runScoreStep(candidate(), dairyRecipe, base);
    expect(without.data?.result.welfare).toMatchObject({ gap: { step: "borrowed" } });

    // Med storen: DB-kildedyret gir rubrikkbevis ⇒ ingrediensens egen skår.
    const withIt = await runScoreStep(candidate(), dairyRecipe, withStore);
    expect(withIt.data?.result.welfare).toMatchObject({ assessed: true });
    expect(withIt.data?.result.welfare).not.toHaveProperty("gap");
  });

  it("DB-kildedyr: en feilende `welfareSources`-store stopper ikke skåringen (faller tilbake til seed)", async () => {
    const { ingredient, evidence } = badIngredient();
    const healthOnly = evidence.filter((e) => e.dimension === "health");
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };
    const base = stores(ingredient, healthOnly, saved);
    const store: PipelineStores = {
      ...base,
      welfareSources: { list: () => Promise.reject(new Error("forbigående DB-feil")) },
    };
    const result = await runScoreStep(candidate(), recipe(), store);
    expect(result.outcome).toBe("advanced");
    expect(result.candidate.status).toBe("scored");
  });

  it("flater ut en underoppskrift-linje (subRecipeId) via corpus.getRecipeById (ADR 0120)", async () => {
    const { ingredient, evidence } = badIngredient();
    const healthOnly = evidence.filter((e) => e.dimension === "health");
    const saved = { candidates: [] as RecipeCandidate[], rejected: [] as RejectedCandidate[] };

    // Foreldreretten har KUN en underoppskrift-linje (plassholder «ing-composite» som ikke finnes i
    // ingrediens-storen) som refererer underoppskriften – uten utflating ville den ikke fått helsedata.
    const parent = Recipe.parse({
      id: "recipe-parent",
      title: "Foreldrerett",
      slug: "foreldrerett",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-composite",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
          subRecipeId: "recipe-sub",
        },
      ],
      steps: ["Bland alt."],
      source: { id: "srcmeta-test", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    const sub = Recipe.parse({
      id: "recipe-sub",
      title: "Underoppskrift",
      slug: "underoppskrift",
      servings: 1,
      ingredients: [
        {
          ingredientId: ingredient.id,
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
      ],
      steps: ["Lag underoppskriften."],
      source: { id: "srcmeta-test", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });

    const base = stores(ingredient, healthOnly, saved);
    const withCorpus: PipelineStores = {
      ...base,
      corpus: {
        ...base.corpus,
        getRecipeById: (id) => Promise.resolve(id === "recipe-sub" ? sub : undefined),
      },
    };

    const result = await runScoreStep(candidate(), parent, withCorpus);
    // Helseskåren finnes fordi underoppskriftens ingrediens (med helsebevis) ble flatet inn –
    // plassholderen «ing-composite» har ingen bevis og ville ellers gitt ingen helseprofil.
    expect(result.data?.result.health).not.toBeNull();
    expect(result.data?.result.health?.explanation.evidenceIds.length ?? 0).toBeGreaterThan(0);
  });
});

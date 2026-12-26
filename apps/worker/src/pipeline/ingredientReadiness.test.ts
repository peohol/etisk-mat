import { describe, expect, it } from "vitest";
import {
  EvidenceItem,
  Ingredient,
  Recipe,
  RecipeCandidate,
  type RejectedCandidate,
} from "@etisk-mat/domain";
import { assessIngredientReadiness, describeHeldBack } from "./ingredientReadiness";
import { runGatherEvidenceStep } from "./steps";
import type { PipelineStores } from "./steps";

/**
 * Levedyktighets-/arbeidsliste-vurderingen (ADR 0093, reviderer ADR 0089): bygger arbeidslista
 * (`gaps`) over manglende kjernedata OG avgjør `viable` (kan retten gi minst én delskår?). Bare
 * ikke-levedyktige retter holdes tilbake (`blocked_on_ingredients`); levedyktige-men-ufullstendige
 * retter fortsetter (manglende dimensjoner vises senere som «Ikke vurdert»). Uspesifiserte/garnityr-
 * linjer er korrekt unntatt.
 */

const TS = "2026-06-16T00:00:00.000Z";

function ingredient(
  id: string,
  canonicalName: string,
  category: Ingredient["category"],
  extra: Partial<Ingredient> = {},
): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName,
    slug: id.replace(/^ing-/, ""),
    category,
    evidenceIds: [],
    status: "draft",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });
}

function nutritionEv(ingredientId: string): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-h-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: "Energi: 100 kcal per 100 g",
    dimension: "health",
    value: 100,
    valueUnit: "kcal",
    valueBasis: "per_100g",
    source: {
      id: `srcm-h-${ingredientId}`,
      sourceType: "database",
      title: "Matvaretabellen",
      retrievedAt: TS,
    },
    confidence: 0.85,
    retrievedAt: TS,
  });
}

/** Klimatall og økotoksisitet, som sammen dekker miljø (`hasEnvironmentCoverage`). */
function environmentEv(ingredientId: string): EvidenceItem[] {
  const climate = EvidenceItem.parse({
    id: `ev-e-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: "Klimagassutslipp: 1 kg CO2e per kg",
    dimension: "environment",
    value: 1,
    valueUnit: "kg_co2e",
    valueBasis: "per_kg",
    source: {
      id: `srcm-e-${ingredientId}`,
      sourceType: "database",
      title: "Poore & Nemecek",
      retrievedAt: TS,
    },
    confidence: 0.7,
    retrievedAt: TS,
  });
  return [climate, { ...climate, id: `ev-tox-${ingredientId}`, valueUnit: "ctue_ecotox" }];
}

/** In-memory porter parametrisert med ingredienser + bevis (mønster fra runScoreStep.test.ts). */
function stores(
  ingredients: Ingredient[],
  evidence: EvidenceItem[],
  saved: RecipeCandidate[],
): PipelineStores {
  let counter = 0;
  const byId = new Map(ingredients.map((i) => [i.id, i] as const));
  return {
    candidates: { save: (c) => (saved.push(c), Promise.resolve()) },
    rejected: {
      existsByFingerprint: () => Promise.resolve(false),
      save: (_r: RejectedCandidate) => Promise.resolve(),
    },
    corpus: {
      hasFingerprint: () => Promise.resolve(false),
      findComparableRecipes: () => Promise.resolve([]),
    },
    ingredients: {
      listCanonical: () =>
        Promise.resolve(ingredients.map((i) => ({ id: i.id, canonicalName: i.canonicalName }))),
      saveDraft: () => Promise.resolve(),
      getById: (id) => Promise.resolve(byId.get(id)),
    },
    evidence: {
      nutritionFor: (id) =>
        Promise.resolve(evidence.filter((e) => e.subjectId === id && e.dimension === "health")),
      environmentFor: (id) =>
        Promise.resolve(
          evidence.filter((e) => e.subjectId === id && e.dimension === "environment"),
        ),
      welfareFor: () => Promise.resolve([]),
    },
    now: () => new Date(TS),
    createId: () => `run-${(counter += 1)}`,
  };
}

function candidate(): RecipeCandidate {
  return RecipeCandidate.parse({
    id: "cand-1",
    status: "canonicalized",
    sourceRecordId: "src-test",
    sourceUrl: "https://www.example.com/x",
    fingerprint: "url:example.com/x",
    recipeId: "recipe-guacamole",
    provenanceRunIds: ["a", "b", "c", "d"],
    discoveredAt: TS,
    statusChangedAt: TS,
  });
}

describe("assessIngredientReadiness (ADR 0093)", () => {
  it("avokado uten ernæring/miljø (alene) → ikke levedyktig; arbeidslista har avokado", async () => {
    // Avokado: har masse (200 g), men ingen ernæring og ingen miljø ⇒ den eneste substansielle
    // linjen kan ikke gi noen delskår ⇒ ikke levedyktig (holdes tilbake). Salt (uspesifisert) og
    // koriander (garnityr) teller verken i viable eller gaps.
    const ingredients = [
      ingredient("ing-avokado", "avokado", "frukt"),
      ingredient("ing-salt", "salt", "annet"),
      ingredient("ing-koriander", "koriander", "krydder_urter"),
    ];
    const recipe = Recipe.parse({
      id: "recipe-guacamole",
      title: "Guacamole",
      slug: "guacamole",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-avokado",
          displayQuantity: 200,
          displayUnit: "g",
          canonicalQuantity: 200,
          canonicalUnit: "g",
        },
        { ingredientId: "ing-salt", unspecifiedQuantity: true, note: "etter behov" },
        {
          ingredientId: "ing-koriander",
          displayQuantity: 10,
          displayUnit: "g",
          canonicalQuantity: 10,
          canonicalUnit: "g",
          isGarnish: true,
        },
      ],
      steps: ["Mos avokado."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });

    const assessment = await assessIngredientReadiness(recipe, stores(ingredients, [], []));
    expect(assessment.viable).toBe(false);
    expect(assessment.gaps).toHaveLength(1);
    expect(assessment.gaps[0]?.ingredientId).toBe("ing-avokado");
    expect(assessment.gaps[0]?.name).toBe("avokado");
    expect(assessment.gaps[0]?.missing).toEqual(["ernæring", "miljø"]);
    // Avokado mangler all næringsdata ⇒ tom ingrediensside ⇒ holder tilbake (ADR 0098).
    expect(assessment.incompleteIngredients.map((g) => g.ingredientId)).toEqual(["ing-avokado"]);
  });

  it("mal uten mengder (alle linjer «etter smak») → egen ærlig forklaring, ikke tom mangelliste (ADR 0163)", async () => {
    // «Stekt ris»-klassen (Fase A-funn #3): ALLE linjer er uspesifiserte. Retten er ikke levedyktig,
    // men arbeidslista er TOM – fill-in har ingenting å fylle. describeHeldBack skal si det eksplisitt.
    const ingredients = [ingredient("ing-ris", "ris", "korn"), ingredient("ing-egg", "egg", "egg")];
    const recipe = Recipe.parse({
      id: "recipe-stekt-ris",
      title: "Stekt ris",
      slug: "stekt-ris",
      servings: 2,
      ingredients: [
        { ingredientId: "ing-ris", unspecifiedQuantity: true, note: "etter behov" },
        { ingredientId: "ing-egg", unspecifiedQuantity: true, note: "etter smak" },
      ],
      steps: ["Stek risen med egg."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    const assessment = await assessIngredientReadiness(recipe, stores(ingredients, [], []));
    expect(assessment.viable).toBe(false);
    expect(assessment.gaps).toHaveLength(0);
    expect(assessment.substantialLines).toBe(0);
    expect(assessment.unspecifiedLines).toBe(2);
    const message = describeHeldBack(assessment);
    expect(message).toContain("mal uten mengder");
    expect(message).toContain("ADR 0163");
  });

  it("underoppskrift-linje (subRecipeId) er levedyktig og gates ikke mot plassholderen (ADR 0120)", async () => {
    // Plassholderen «ing-pico» har ingen ernærings-/miljødata (den er en sammensatt rett, ikke en ekte
    // ingrediens). Uten unntaket ville retten blitt holdt tilbake på plassholderens manglende næring og
    // aldri nådd skåringen. Med en subRecipeId teller linjen som levedyktig (underoppskriften er publisert
    // og har bestått sin egen gate) og gir ingen gap.
    const ingredients = [ingredient("ing-pico", "pico de gallo", "annet")];
    const recipe = Recipe.parse({
      id: "recipe-guac",
      title: "Guacamole",
      slug: "guacamole",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-pico",
          displayQuantity: 200,
          displayUnit: "g",
          canonicalQuantity: 200,
          canonicalUnit: "g",
          subRecipeId: "recipe-pico",
        },
      ],
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    const assessment = await assessIngredientReadiness(recipe, stores(ingredients, [], []));
    expect(assessment.viable).toBe(true);
    expect(assessment.gaps).toHaveLength(0);
    expect(assessment.incompleteIngredients).toHaveLength(0);
  });

  it("tom næringsside holder tilbake selv om retten er levedyktig (ADR 0098); tynt miljø gjør det ikke", async () => {
    // Avokado: masse + ernæring, men UTEN miljø ⇒ levedyktig, og «tynt miljø» holder IKKE tilbake
    // (vises som «Ikke vurdert», ADR 0093/0094). Tomat: ingen næringsdata ⇒ tom ingrediensside ⇒
    // holder retten tilbake (ADR 0098) til den fylles eller merkes «ikke mulig å fylle ut».
    const ingredients = [
      ingredient("ing-avokado", "avokado", "frukt"),
      ingredient("ing-tomat", "tomat", "grønnsak"),
    ];
    const recipe = Recipe.parse({
      id: "recipe-salat",
      title: "Avokadosalat",
      slug: "avokadosalat",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-avokado",
          displayQuantity: 200,
          displayUnit: "g",
          canonicalQuantity: 200,
          canonicalUnit: "g",
        },
        {
          ingredientId: "ing-tomat",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
      ],
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    const assessment = await assessIngredientReadiness(
      recipe,
      stores(ingredients, [nutritionEv("ing-avokado")], []),
    );
    expect(assessment.viable).toBe(true);
    expect(assessment.gaps.map((g) => g.ingredientId)).toEqual(["ing-avokado", "ing-tomat"]);
    // Kun tomat (tom næringsside) holder tilbake; avokado mangler bare miljø (tynt ⇒ publiseres).
    expect(assessment.incompleteIngredients.map((g) => g.ingredientId)).toEqual(["ing-tomat"]);
  });

  it("uløst masse på stk uten gramPerPiece teller som manglende masse", async () => {
    const ingredients = [ingredient("ing-lok", "løk", "grønnsak")]; // ingen gramPerPiece
    const recipe = Recipe.parse({
      id: "recipe-loksuppe",
      title: "Løksuppe",
      slug: "loksuppe",
      servings: 2,
      ingredients: [{ ingredientId: "ing-lok", displayQuantity: 2, displayUnit: "stk" }],
      steps: ["Skjær løk."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    const assessment = await assessIngredientReadiness(recipe, stores(ingredients, [], []));
    expect(assessment.gaps[0]?.missing).toContain("masse");
    expect(assessment.viable).toBe(false);
  });

  it.each([
    [{ skive: 40 }, false],
    [undefined, true],
  ])(
    "veier en skive med delvekten, aldri med hele brødet (delvekt %j, #674)",
    async (parts, missing) => {
      const loaf = {
        ...ingredient("ing-loff", "loff", "korn"),
        gramPerPiece: 750,
        ...(parts ? { gramPerCountedUnit: parts } : {}),
      };
      const recipe = Recipe.parse({
        id: "recipe-toast",
        title: "Toast",
        slug: "toast",
        servings: 2,
        ingredients: [
          {
            ingredientId: "ing-loff",
            displayQuantity: 3,
            displayUnit: "stk",
            countedUnit: "skive",
          },
        ],
        steps: ["Rist brødet."],
        source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
        createdAt: TS,
        updatedAt: TS,
      });
      const assessment = await assessIngredientReadiness(recipe, stores([loaf], [], []));
      expect(assessment.gaps[0]?.missing.includes("masse")).toBe(missing);
    },
  );

  it("vann unntas fra ernæringskravet, og N/A-miljø (salt) er ikke et hull", async () => {
    // Vann: har masse, ingen ernæring (unntatt), miljø N/A (dokumentert hull) ⇒ ingen hull.
    // Salt: har masse, ingen ernæring (IKKE unntatt), miljø N/A ⇒ mangler kun ernæring.
    const ingredients = [
      ingredient("ing-vann", "vann", "annet"),
      ingredient("ing-salt", "salt", "annet"),
    ];
    const recipe = Recipe.parse({
      id: "recipe-saltvann",
      title: "Saltvann",
      slug: "saltvann",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-vann",
          displayQuantity: 500,
          displayUnit: "ml",
          canonicalQuantity: 500,
          canonicalUnit: "ml",
        },
        {
          ingredientId: "ing-salt",
          displayQuantity: 5,
          displayUnit: "g",
          canonicalQuantity: 5,
          canonicalUnit: "g",
        },
      ],
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    const assessment = await assessIngredientReadiness(recipe, stores(ingredients, [], []));
    expect(assessment.gaps.map((g) => g.ingredientId)).toEqual(["ing-salt"]);
    expect(assessment.gaps[0]?.missing).toEqual(["ernæring"]);
    // Ingen linje har masse + dimensjonsbevis (vann/salt har ingen ernærings-/miljøbevis her).
    expect(assessment.viable).toBe(false);
  });

  it("låntaker uten eget næringsbevis holdes IKKE tilbake når et datalån dekker næringen (ADR 0130/0131)", async () => {
    // Kajennepepper har ingen egen næringsoppføring, men låner fra chilipulver (ADR 0129/0130). Skåringen
    // union-er den lånte næringen inn; gaten må kjenne det SAMME lånet, ellers holdes retten feilaktig
    // tilbake som «tom ingrediensside» (ADR 0098) selv om skåringen straks fyller hullet.
    const ingredients = [
      ingredient("ing-kikerter", "kikerter", "belgfrukt"),
      ingredient("ing-kajennepepper", "kajennepepper", "krydder_urter"),
    ];
    const recipe = Recipe.parse({
      id: "recipe-x",
      title: "Testrett",
      slug: "testrett",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-kikerter",
          displayQuantity: 200,
          displayUnit: "g",
          canonicalQuantity: 200,
          canonicalUnit: "g",
        },
        {
          ingredientId: "ing-kajennepepper",
          displayQuantity: 1,
          displayUnit: "ts",
          canonicalQuantity: 5,
          canonicalUnit: "ml",
        },
      ],
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    // Uten lån-informasjon: kajennepepper mangler næring ⇒ tom side ⇒ holdes tilbake.
    const withoutBorrow = await assessIngredientReadiness(
      recipe,
      stores(ingredients, [nutritionEv("ing-kikerter"), ...environmentEv("ing-kikerter")], []),
    );
    expect(withoutBorrow.incompleteIngredients.map((g) => g.ingredientId)).toEqual([
      "ing-kajennepepper",
    ]);
    // Med lån-informasjon (kajennepepper får lånt næring): ingen tom side, retten kan gå videre.
    const withBorrow = await assessIngredientReadiness(
      recipe,
      stores(ingredients, [nutritionEv("ing-kikerter"), ...environmentEv("ing-kikerter")], []),
      { nutritionFromBorrow: new Set(["ing-kajennepepper"]) },
    );
    expect(withBorrow.incompleteIngredients).toHaveLength(0);
    expect(withBorrow.viable).toBe(true);
    // Kajennepepper har ikke miljøbevis, men tørket krydder er et dokumentert miljøhull (regel
    // a76136bb, ADR 0074), så det står ikke igjen som hull.
    expect(withBorrow.gaps).toHaveLength(0);
  });
});

describe("herdet miljø-N/A-regel: kun dokumenterte hull er N/A (ADR 0091/0093)", () => {
  /** Bygger en enkel oppskrift med én substansiell linje (løst masse) for ingrediensen. */
  function oneLineRecipe(ingredientId: string): Recipe {
    return Recipe.parse({
      id: "recipe-en-linje",
      title: "Testrett",
      slug: "testrett",
      servings: 1,
      ingredients: [
        {
          ingredientId,
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        },
      ],
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
  }

  it("ikke-mappbar ikke-hull uten miljøbevis → «miljø» i arbeidslista, men levedyktig (ADR 0093)", async () => {
    // ADR 0091 skiller fortsatt ekte hull fra N/A: en oppdiktet «eksotiskfrukt» (kategori «annet»,
    // intet P&N-nøkkelord) er IKKE et dokumentert hull, så manglende miljø er et ekte hull i
    // arbeidslista. MEN den har ernæring (+ masse) ⇒ retten kan gi en helse-delskår ⇒ levedyktig
    // (ADR 0093): miljø vises som «Ikke vurdert» i stedet for å holde retten tilbake.
    const ing = ingredient("ing-eksotiskfrukt", "eksotiskfrukt", "annet");
    const assessment = await assessIngredientReadiness(
      oneLineRecipe("ing-eksotiskfrukt"),
      stores([ing], [nutritionEv("ing-eksotiskfrukt")], []),
    );
    expect(assessment.viable).toBe(true);
    expect(assessment.gaps).toHaveLength(1);
    expect(assessment.gaps[0]?.missing).toEqual(["miljø"]);
  });

  it("et dokumentert hull (salt/pepper) uten miljøbevis → IKKE «miljø» i arbeidslista (ADR 0091)", async () => {
    // Dokumenterte hull kan ikke skaffe miljøbevis, så manglende miljø er aldri et hull. Salt/pepper
    // har ernæring her (+ masse) ⇒ ingen hull i det hele tatt, og levedyktig.
    for (const [id, name] of [
      ["ing-salt", "salt"],
      ["ing-pepper", "pepper"],
    ] as const) {
      const ing = ingredient(id, name, "annet");
      const assessment = await assessIngredientReadiness(
        oneLineRecipe(id),
        stores([ing], [nutritionEv(id)], []),
      );
      expect(assessment.gaps.flatMap((g) => g.missing)).not.toContain("miljø");
      expect(assessment.viable).toBe(true);
    }
  });

  it("en ingrediens MED miljøbevis er levedyktig og uten hull (sanity)", async () => {
    const ing = ingredient("ing-eksotiskfrukt", "eksotiskfrukt", "annet");
    const assessment = await assessIngredientReadiness(
      oneLineRecipe("ing-eksotiskfrukt"),
      stores([ing], [nutritionEv("ing-eksotiskfrukt"), ...environmentEv("ing-eksotiskfrukt")], []),
    );
    expect(assessment.viable).toBe(true);
    expect(assessment.gaps).toHaveLength(0);
  });

  it("klimatall uten økotoksisitet gir skår, men er fortsatt et miljøhull (#801)", async () => {
    const ing = ingredient("ing-eksotiskfrukt", "eksotiskfrukt", "annet");
    const climateOnly = environmentEv(ing.id).slice(0, 1);
    const assessment = await assessIngredientReadiness(
      oneLineRecipe(ing.id),
      stores([ing], [nutritionEv(ing.id), ...climateOnly], []),
    );
    expect(assessment.viable).toBe(true);
    expect(assessment.heldBack).toBe(false);
    expect(assessment.gaps).toEqual([expect.objectContaining({ missing: ["miljø"] })]);
  });
});

describe("runGatherEvidenceStep + levedyktighets-gaten (ADR 0093)", () => {
  function guacamole(): Recipe {
    return Recipe.parse({
      id: "recipe-guacamole",
      title: "Guacamole",
      slug: "guacamole",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-avokado",
          displayQuantity: 200,
          displayUnit: "g",
          canonicalQuantity: 200,
          canonicalUnit: "g",
        },
        { ingredientId: "ing-salt", unspecifiedQuantity: true, note: "etter behov" },
      ],
      steps: ["Mos avokado."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
  }

  it("HOLDER TILBAKE (blocked_on_ingredients) når retten ikke kan gi NOEN delskår", async () => {
    // Avokado har masse, men verken ernæring eller miljø; salt er uspesifisert (unntatt). Ingen linje
    // kan gi en delskår ⇒ ikke levedyktig ⇒ holdes tilbake (admin-kø for datautfylling).
    const ingredients = [
      ingredient("ing-avokado", "avokado", "frukt"),
      ingredient("ing-salt", "salt", "annet"),
    ];
    const saved: RecipeCandidate[] = [];
    const result = await runGatherEvidenceStep(
      candidate(),
      guacamole(),
      stores(ingredients, [], saved),
    );

    expect(result.candidate.status).toBe("blocked_on_ingredients");
    // Ingen dekningsrapport produseres når retten holdes tilbake.
    expect(result.data).toBeUndefined();
    // Meldingen sier HOLDT TILBAKE og peker på avokado som en tom ingrediensside (ADR 0098).
    expect(result.candidate.lastError).toContain("HOLDT TILBAKE");
    expect(result.candidate.lastError).toContain(
      "avokado mangler næringsdata (tom ingrediensside)",
    );
    // Provenance-løpene bevares (ingen modellkjøring lagt til).
    expect(result.candidate.provenanceRunIds).toEqual(["a", "b", "c", "d"]);
    expect(saved.map((c) => c.status)).toEqual(["blocked_on_ingredients"]);
  });

  it("FORTSETTER (evidence_gathered) når retten er levedyktig selv om en dimensjon mangler (ADR 0093)", async () => {
    // Avokado har masse + ernæring, men INGEN miljø. Tidligere (ADR 0089) ville et miljøhull parkert
    // retten; nå er den levedyktig (kan gi en helse-delskår) ⇒ fortsetter, og miljø vises senere som
    // «Ikke vurdert». Dette er kjernen i ADR 0093.
    const ingredients = [
      ingredient("ing-avokado", "avokado", "frukt"),
      ingredient("ing-salt", "salt", "annet"),
    ];
    const evidence = [nutritionEv("ing-avokado")]; // bare ernæring, ikke miljø
    const saved: RecipeCandidate[] = [];
    const result = await runGatherEvidenceStep(
      candidate(),
      guacamole(),
      stores(ingredients, evidence, saved),
    );

    expect(result.candidate.status).toBe("evidence_gathered");
    expect(result.outcome).toBe("advanced");
    expect(saved.map((c) => c.status)).toEqual(["evidence_gathered"]);
  });

  it("FORTSETTER (evidence_gathered) når alle substansielle ingredienser er komplette", async () => {
    // Avokado komplett (masse + ernæring + miljø); salt er uspesifisert ⇒ unntatt.
    const ingredients = [
      ingredient("ing-avokado", "avokado", "frukt"),
      ingredient("ing-salt", "salt", "annet"),
    ];
    const evidence = [nutritionEv("ing-avokado"), ...environmentEv("ing-avokado")];
    const saved: RecipeCandidate[] = [];
    const result = await runGatherEvidenceStep(
      candidate(),
      guacamole(),
      stores(ingredients, evidence, saved),
    );

    expect(result.candidate.status).toBe("evidence_gathered");
    expect(result.outcome).toBe("advanced");
    // Bevisinnsamlingen kjørte: avokado er ernæringsdekket.
    const avokado = result.data?.coverage.find((c) => c.ingredientId === "ing-avokado");
    expect(avokado?.covered).toBe(true);
    expect(saved.map((c) => c.status)).toEqual(["evidence_gathered"]);
  });
});

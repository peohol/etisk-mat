import { describe, expect, it } from "vitest";
import {
  EvidenceItem,
  Ingredient,
  Recipe,
  RecipeCandidate,
  type RejectedCandidate,
} from "@etisk-mat/domain";
import { assessIngredientReadiness } from "./ingredientReadiness";
import { runGatherEvidenceStep } from "./steps";
import type { PipelineStores } from "./steps";

/**
 * Fullstendighets-gaten (ADR 0089): parkerer en kanonisert oppskrift når en SUBSTANSIELL ingrediens
 * mangler kjernedata (masse/ernæring/miljø), og slipper den gjennom når alt er på plass – med
 * uspesifiserte/garnityr-linjer korrekt unntatt.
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
    source: { id: `srcm-h-${ingredientId}`, sourceType: "database", title: "Matvaretabellen", retrievedAt: TS },
    confidence: 0.85,
    retrievedAt: TS,
  });
}

function environmentEv(ingredientId: string): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-e-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: "Klimagassutslipp: 1 kg CO2e per kg",
    dimension: "environment",
    value: 1,
    valueUnit: "kg_co2e",
    valueBasis: "per_kg",
    source: { id: `srcm-e-${ingredientId}`, sourceType: "database", title: "Poore & Nemecek", retrievedAt: TS },
    confidence: 0.7,
    retrievedAt: TS,
  });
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
    corpus: { hasFingerprint: () => Promise.resolve(false), findComparableRecipes: () => Promise.resolve([]) },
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
        Promise.resolve(evidence.filter((e) => e.subjectId === id && e.dimension === "environment")),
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

describe("assessIngredientReadiness (ADR 0089)", () => {
  it("avokado uten ernæring/miljø → ikke klar; uspesifisert + garnityr unntatt", async () => {
    // Avokado: har masse (200 g), men ingen ernæring og ingen miljø (P&N kan mappe «frukt» → Other
    // Fruit, så miljø ER skaffbart ⇒ teller som hull). Salt (uspesifisert) og koriander (garnityr)
    // skal aldri blokkere.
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
        { ingredientId: "ing-avokado", displayQuantity: 200, displayUnit: "g", canonicalQuantity: 200, canonicalUnit: "g" },
        { ingredientId: "ing-salt", unspecifiedQuantity: true, note: "etter behov" },
        { ingredientId: "ing-koriander", displayQuantity: 10, displayUnit: "g", canonicalQuantity: 10, canonicalUnit: "g", isGarnish: true },
      ],
      steps: ["Mos avokado."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });

    const assessment = await assessIngredientReadiness(recipe, stores(ingredients, [], []));
    expect(assessment.ready).toBe(false);
    expect(assessment.gaps).toHaveLength(1);
    expect(assessment.gaps[0]?.ingredientId).toBe("ing-avokado");
    expect(assessment.gaps[0]?.name).toBe("avokado");
    expect(assessment.gaps[0]?.missing).toEqual(["ernæring", "miljø"]);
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
  });

  it("vann unntas fra ernæringskravet, og N/A-miljø (salt) blokkerer ikke", async () => {
    // Vann: har masse, ingen ernæring (unntatt), miljø N/A (P&N → undefined) ⇒ ingen hull.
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
        { ingredientId: "ing-vann", displayQuantity: 500, displayUnit: "ml", canonicalQuantity: 500, canonicalUnit: "ml" },
        { ingredientId: "ing-salt", displayQuantity: 5, displayUnit: "g", canonicalQuantity: 5, canonicalUnit: "g" },
      ],
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    const assessment = await assessIngredientReadiness(recipe, stores(ingredients, [], []));
    expect(assessment.gaps.map((g) => g.ingredientId)).toEqual(["ing-salt"]);
    expect(assessment.gaps[0]?.missing).toEqual(["ernæring"]);
  });
});

describe("herdet miljø-N/A-regel: kun dokumenterte hull er N/A (ADR 0091)", () => {
  /** Bygger en enkel oppskrift med én substansiell linje (løst masse) for ingrediensen. */
  function oneLineRecipe(ingredientId: string): Recipe {
    return Recipe.parse({
      id: "recipe-en-linje",
      title: "Testrett",
      slug: "testrett",
      servings: 1,
      ingredients: [
        { ingredientId, displayQuantity: 100, displayUnit: "g", canonicalQuantity: 100, canonicalUnit: "g" },
      ],
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
  }

  it("en IKKE-mappbar IKKE-hull-ingrediens uten miljøbevis → «miljø» mangler (PARKERER, ADR 0091)", async () => {
    // Kjernen i herdingen: en oppdiktet «eksotiskfrukt» (kategori «annet», intet P&N-nøkkelord, intet
    // kategori-fallback) er IKKE et dokumentert hull. Før behandlet gaten «P&N fant ingenting» som
    // N/A, så den slapp forbi OG telte som null miljø. Nå er den et ekte hull → retten parkeres.
    const ing = ingredient("ing-eksotiskfrukt", "eksotiskfrukt", "annet");
    // Har ernæring (så bare miljø er i spill), men ingen miljøbevis.
    const assessment = await assessIngredientReadiness(
      oneLineRecipe("ing-eksotiskfrukt"),
      stores([ing], [nutritionEv("ing-eksotiskfrukt")], []),
    );
    expect(assessment.ready).toBe(false);
    expect(assessment.gaps).toHaveLength(1);
    expect(assessment.gaps[0]?.missing).toEqual(["miljø"]);
  });

  it("et dokumentert hull (salt/pepper) uten miljøbevis → IKKE «miljø» (slipper forbi, ADR 0091)", async () => {
    // Dokumenterte hull kan ikke skaffe miljøbevis, så manglende miljø blokkerer aldri. Salt/pepper
    // har ernæring her (så ernæring ikke forstyrrer), og ingen miljøbevis – likevel ingen miljø-hull.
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
      expect(assessment.ready).toBe(true);
    }
  });

  it("en ingrediens MED miljøbevis slipper forbi (sanity, ADR 0091)", async () => {
    // En ikke-hull-vare som FAKTISK har miljøbevis skal ikke parkere på miljø.
    const ing = ingredient("ing-eksotiskfrukt", "eksotiskfrukt", "annet");
    const assessment = await assessIngredientReadiness(
      oneLineRecipe("ing-eksotiskfrukt"),
      stores([ing], [nutritionEv("ing-eksotiskfrukt"), environmentEv("ing-eksotiskfrukt")], []),
    );
    expect(assessment.ready).toBe(true);
    expect(assessment.gaps).toHaveLength(0);
  });
});

describe("runGatherEvidenceStep + fullstendighets-gaten (ADR 0089)", () => {
  function guacamole(): Recipe {
    return Recipe.parse({
      id: "recipe-guacamole",
      title: "Guacamole",
      slug: "guacamole",
      servings: 2,
      ingredients: [
        { ingredientId: "ing-avokado", displayQuantity: 200, displayUnit: "g", canonicalQuantity: 200, canonicalUnit: "g" },
        { ingredientId: "ing-salt", unspecifiedQuantity: true, note: "etter behov" },
      ],
      steps: ["Mos avokado."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
  }

  it("PARKERER (blocked_on_ingredients) når en substansiell ingrediens mangler kjernedata", async () => {
    const ingredients = [
      ingredient("ing-avokado", "avokado", "frukt"),
      ingredient("ing-salt", "salt", "annet"),
    ];
    const saved: RecipeCandidate[] = [];
    const result = await runGatherEvidenceStep(candidate(), guacamole(), stores(ingredients, [], saved));

    expect(result.candidate.status).toBe("blocked_on_ingredients");
    // Ingen dekningsrapport produseres når retten parkeres.
    expect(result.data).toBeUndefined();
    // Rapporten nevner avokado + de manglende dimensjonene, og at den ikke er til manuell review.
    expect(result.candidate.lastError).toContain("PARKERT");
    expect(result.candidate.lastError).toContain("avokado mangler ernæring, miljø");
    // Provenance-løpene bevares (ingen modellkjøring lagt til).
    expect(result.candidate.provenanceRunIds).toEqual(["a", "b", "c", "d"]);
    expect(saved.map((c) => c.status)).toEqual(["blocked_on_ingredients"]);
  });

  it("FORTSETTER (evidence_gathered) når alle substansielle ingredienser er komplette", async () => {
    // Avokado komplett (masse + ernæring + miljø); salt er uspesifisert ⇒ unntatt.
    const ingredients = [
      ingredient("ing-avokado", "avokado", "frukt"),
      ingredient("ing-salt", "salt", "annet"),
    ];
    const evidence = [nutritionEv("ing-avokado"), environmentEv("ing-avokado")];
    const saved: RecipeCandidate[] = [];
    const result = await runGatherEvidenceStep(candidate(), guacamole(), stores(ingredients, evidence, saved));

    expect(result.candidate.status).toBe("evidence_gathered");
    expect(result.outcome).toBe("advanced");
    // Bevisinnsamlingen kjørte: avokado er ernæringsdekket. (Salt er uspesifisert ⇒ unntatt av
    // GATEN, men dekningsrapporten teller fortsatt alle distinkte ingredienser – salt blir et
    // ernæringshull i rapporten, som er greit: gaten har alt sluppet retten gjennom.)
    const avokado = result.data?.coverage.find((c) => c.ingredientId === "ing-avokado");
    expect(avokado?.covered).toBe(true);
    expect(saved.map((c) => c.status)).toEqual(["evidence_gathered"]);
  });
});

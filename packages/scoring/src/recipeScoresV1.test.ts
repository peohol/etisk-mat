import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe, Score } from "@etisk-mat/domain";
import { recipeScoresV1 } from "./index";

const TS = "2026-06-01T00:00:00.000Z";
const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(id: string, opts: { category?: string } = {}): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: opts.category ?? "grønnsak",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

let evSeq = 0;
function ev(
  ingredientId: string,
  dimension: string,
  unit: string,
  value: number,
  basis = "per_100g",
  confidence = 0.8,
): EvidenceItem {
  evSeq += 1;
  return EvidenceItem.parse({
    id: `ev-${evSeq}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${unit} (${basis})`,
    dimension,
    value,
    valueUnit: unit,
    valueBasis: basis,
    source: SOURCE,
    confidence,
    retrievedAt: TS,
  });
}

function gLine(ingredientId: string, grams: number): Record<string, unknown> {
  return {
    ingredientId,
    displayQuantity: grams,
    displayUnit: "g",
    canonicalQuantity: grams,
    canonicalUnit: "g",
    optional: false,
  };
}

function recipeOf(lines: Record<string, unknown>[]): Recipe {
  return Recipe.parse({
    id: "recipe-1",
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings: 2,
    ingredients: lines,
    steps: ["Bland alt sammen."],
    source: SOURCE,
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function run(
  lines: Record<string, unknown>[],
  ingredients: Ingredient[],
  evidence: EvidenceItem[],
) {
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const item of evidence) {
    const key = item.subjectId ?? "";
    evidenceByIngredientId.set(key, [...(evidenceByIngredientId.get(key) ?? []), item]);
  }
  return recipeScoresV1(
    {
      recipe: recipeOf(lines),
      ingredientsById: new Map(ingredients.map((i) => [i.id, i] as const)),
      evidenceByIngredientId,
    },
    { computedAt: TS },
  );
}

describe("recipeScoresV1 (helse @1.3.0, miljø @1.1.0, velferd/etikk @1.0.0)", () => {
  it("helse: rettens næringsprofil per 100 g mater de godkjente avbildningene (health-recipe@1.2.1)", () => {
    // To linjer à 100 g: fiber 10 og 0 → rettens fiber per 100 g = 5. Med kun fiberdata har bare
    // delskår A (gunstig næringstetthet) grunnlag → mapFiberPer100g(5) (renormalisert til seg selv).
    // health@1.2.1 (ADR 0101): «høyt fiberinnhold» = 6 g/100 g (EU) → (5/6)·100 = 83,3 (var 50 i 1.2.0).
    const result = run(
      [gLine("a", 100), gLine("b", 100)],
      [ing("a"), ing("b")],
      [ev("a", "health", "g_fiber", 10), ev("b", "health", "g_fiber", 0)],
    );
    expect(result.health).not.toBeNull();
    const health = result.health!;
    expect(() => Score.parse(health)).not.toThrow();
    expect(health.subjectType).toBe("recipe");
    expect(health.basis).toBe("per_100g");
    expect(health.formulaVersion).toBe("health-recipe@1.3.0");
    // health@1.3.0: A/B/C som før (renorm 83,333) + matgruppe-delskår D=88 (grønnsak) vektet inn (10/100).
    expect(health.value).toBeCloseTo(84.37, 2);
    expect(health.explanation.caveats.some((c) => c.includes("tilberedte"))).toBe(true);
    expect(
      health.explanation.caveats.some((c) => c.includes("holder ikke oppskriften tilbake")),
    ).toBe(true);
  });

  it("helse: profilen normaliseres mot dekket masse (udekkede linjer antas ikke null)", () => {
    // Linje a (100 g) har fiber 10; linje b (300 g) mangler fiberbevis → profil = 10, ikke 2.5.
    const result = run(
      [gLine("a", 100), gLine("b", 300)],
      [ing("a"), ing("b")],
      [ev("a", "health", "g_fiber", 10)],
    );
    // mapFiberPer100g(10) = 100 (delskår A). + matgruppe-delskår D=88 (grønnsak): (100·35 + 88·10)/45 = 97,333.
    expect(result.health!.value).toBeCloseTo(97.333, 2);
  });

  it("miljø: massevektet intensitet per kg med konservativt scenario per ingrediens", () => {
    // a: 200 g, klima 1 og 5 (scenarioer) → konservativt 5. b: 200 g, klima 1.
    // Rettens intensitet = (5×0.2 + 1×0.2)/0.4 = 3 → 100 − 20·log2(4) = 60.
    const result = run(
      [gLine("a", 200), gLine("b", 200)],
      [ing("a"), ing("b")],
      [
        ev("a", "environment", "kg_co2e", 1, "per_kg"),
        ev("a", "environment", "kg_co2e", 5, "per_kg"),
        ev("b", "environment", "kg_co2e", 1, "per_kg"),
      ],
    );
    expect(result.environment).not.toBeNull();
    expect(result.environment!.value).toBeCloseTo(60, 4);
    expect(result.environment!.formulaVersion).toBe("environment-recipe@1.1.0");
    expect(result.environment!.basis).toBe("per_100g");
  });

  it("dyrevelferd: massevektet over animalske ingredienser; planteoppskrift → not_applicable", () => {
    const plant = run([gLine("a", 100)], [ing("a")], []);
    expect(plant.welfare.applicable).toBe(false);
    expect(plant.welfare.assessed).toBe(false);

    // Kjøtt 300 g (wq_health 80) + grønnsak 100 g → vektes kun over animalsk masse.
    const mixed = run(
      [gLine("meat", 300), gLine("veg", 100)],
      [ing("meat", { category: "kjøtt" }), ing("veg")],
      [ev("meat", "welfare", "wq_health", 80, "absolute")],
    );
    expect(mixed.welfare.assessed).toBe(true);
    if (mixed.welfare.assessed) {
      expect(mixed.welfare.score.value).toBeCloseTo(80, 5);
      expect(mixed.welfare.score.formulaVersion).toBe("welfare-recipe@1.1.0");
    }
  });

  it("dyrevelferd: animalsk ingrediens UTEN velferdsdata → «Ikke vurdert», IKKE 1/100 (ADR 0135)", () => {
    // Meieri (matfløte-tilfellet) uten skårbar velferdsdata: dyrevelferd skal være ikke-vurdert,
    // ikke en gulv-verdi som drar etikken ned.
    const result = run(
      [gLine("dairy", 200), gLine("veg", 100)],
      [ing("dairy", { category: "meieri" }), ing("veg")],
      [
        // Bare næring/miljø for meieriet – ingen wq_*-velferdsbevis.
        ev("dairy", "health", "g_protein", 3),
        ev("dairy", "environment", "kg_co2e", 3, "per_kg"),
        ev("veg", "environment", "kg_co2e", 1, "per_kg"),
      ],
    );
    expect(result.welfare.applicable).toBe(true);
    expect(result.welfare.assessed).toBe(false);
    if (result.welfare.applicable && !result.welfare.assessed) {
      expect(result.welfare.unassessedIngredientIds).toContain("dairy");
    }
    // Ingen velferds-veto fra et datahull.
    expect(result.ethicsVetoes).toEqual([]);
  });

  it("etikk: uvurdert dyrevelferd capper IKKE etikken kunstig (ADR 0135 – Gulrotsuppe-feilen)", () => {
    // Reproduserer #388: meieri uten velferdsdata ga før welfare=1/100 → cap → etikk ~16.
    const result = run(
      [gLine("dairy", 200), gLine("veg", 200)],
      [ing("dairy", { category: "meieri" }), ing("veg")],
      [
        ev("veg", "health", "g_fiber", 6),
        ev("dairy", "health", "g_protein", 3),
        ev("veg", "environment", "kg_co2e", 1, "per_kg"),
        ev("dairy", "environment", "kg_co2e", 3, "per_kg"),
      ],
    );
    expect(result.ethics).not.toBeNull();
    // Etikken er nå basert på helse+miljø (planteformelen), IKKE capet til 25 av et velferds-datahull.
    expect(result.ethics!.value).toBeGreaterThan(25);
    expect(result.ethics!.formulaVersion).toBe("ethics-recipe@1.1.0");
    // Forbehold gjør hullet eksplisitt, og confidence er senket.
    expect(result.ethics!.explanation.caveats.join(" ")).toContain("ikke vurdert");
  });

  it("dyrevelferd: blander vurdert + uvurdert animalsk linje → skår fra den vurderte, senket confidence", () => {
    // Kjøtt MED data (wq_health 80) + meieri UTEN data: skåren bygger på kjøttet alene; meieriet
    // holdes utenfor (ikke en 1/100 som drar snittet ned), og confidence senkes av masseandelen.
    const result = run(
      [gLine("meat", 100), gLine("dairy", 100)],
      [ing("meat", { category: "kjøtt" }), ing("dairy", { category: "meieri" })],
      [ev("meat", "welfare", "wq_health", 80, "absolute")],
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) {
      // Verdien er kjøttets (80), ikke et snitt med 1/100.
      expect(result.welfare.score.value).toBeCloseTo(80, 5);
      expect(result.welfare.score.explanation.caveats.join(" ")).toContain("ikke vurdert for");
    }
  });

  it("etikk: vedtatt geometri over rettens delskårer; kritiske flagg gir veto til gaten", () => {
    const result = run(
      [gLine("meat", 200)],
      [ing("meat", { category: "kjøtt" })],
      [
        ev("meat", "health", "g_fiber", 4),
        ev("meat", "environment", "kg_co2e", 3, "per_kg"),
        ev("meat", "welfare", "wq_slaughter", 10, "absolute"), // < 20 → kritisk flagg
      ],
    );
    expect(result.ethics).not.toBeNull();
    expect(result.ethics!.formulaVersion).toBe("ethics-recipe@1.1.0");
    // Velferd < 20 (med faktiske velferdsdata) → cap 25 skal fortsatt gjelde på rettsnivå.
    expect(result.ethics!.value).toBeLessThanOrEqual(25);
    expect(result.ethicsVetoes).toHaveLength(1);
    // Gate-kontrakten forventer INGREDIENS-id, ikke oppskrifts-id.
    expect(result.ethicsVetoes[0]!.ingredientId).toBe("meat");
    expect(result.ethicsVetoes[0]!.vetoReasons[0]).toContain("meat");
  });

  it("isExampleData smitter fra ingrediensene selv når oppskriften ikke er eksempeldata", () => {
    const realRecipe = Recipe.parse({
      id: "recipe-1",
      title: "Testoppskrift",
      slug: "testoppskrift",
      servings: 2,
      ingredients: [gLine("a", 100)],
      steps: ["Bland alt sammen."],
      source: SOURCE,
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const result = recipeScoresV1(
      {
        recipe: realRecipe,
        ingredientsById: new Map([["a", ing("a")]]), // ingrediens er eksempeldata
        evidenceByIngredientId: new Map([["a", [ev("a", "health", "g_fiber", 10)]]]),
      },
      { computedAt: TS },
    );
    expect(result.health!.isExampleData).toBe(true);
    expect(result.health!.explanation.caveats.some((c) => c.includes("Eksempeldata"))).toBe(true);
  });

  it("etikk uten helse/miljø-grunnlag: null med forklaring (retten holdes ikke tilbake)", () => {
    const result = run([gLine("a", 100)], [ing("a")], []);
    expect(result.health).toBeNull();
    expect(result.environment).toBeNull();
    expect(result.ethics).toBeNull();
    expect(result.ethicsUnavailableReason).toContain("mangler datagrunnlag");
  });

  it("massedekning: uløste linjer gir caveat og lavere confidence, men aldri null-antakelser", () => {
    // Linje b er i stk uten gramPerPiece → uløst masse.
    const stkLine = {
      ingredientId: "b",
      displayQuantity: 1,
      displayUnit: "stk",
      optional: false,
    };
    const result = run(
      [gLine("a", 100), stkLine],
      [ing("a"), ing("b")],
      [ev("a", "health", "g_fiber", 10)],
    );
    expect(result.massCoverage).toBeCloseTo(0.5, 5);
    expect(result.health!.explanation.caveats.some((c) => c.includes("Ufullstendig masse"))).toBe(
      true,
    );
    // Verdien er den dekkede profilens (mapFiberPer100g(10) = 100) + matgruppe-delskår D=88: 97,333.
    expect(result.health!.value).toBeCloseTo(97.333, 2);
  });
});

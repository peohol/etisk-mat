import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe, Score } from "@etisk-mat/domain";
import { recipeHealthScore } from "./index";

const TS = "2026-06-01T00:00:00.000Z";

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(
  id: string,
  opts: { density?: number; name?: string; isExampleData?: boolean } = {},
): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: opts.name ?? id,
    slug: id,
    category: "annet",
    ...(opts.density !== undefined ? { densityGramPerMl: opts.density } : {}),
    evidenceIds: [],
    isExampleData: opts.isExampleData ?? true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function nut(ingredientId: string, unit: string, value: number): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-${ingredientId}-${unit}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${unit} per 100 g`,
    dimension: "health",
    value,
    valueUnit: unit,
    valueBasis: "per_100g",
    source: SOURCE,
    confidence: 0.8,
    retrievedAt: TS,
  });
}

function line(
  ingredientId: string,
  canonicalUnit: "g" | "ml",
  canonicalQuantity: number,
): Record<string, unknown> {
  return {
    ingredientId,
    displayQuantity: canonicalQuantity,
    displayUnit: canonicalUnit,
    canonicalQuantity,
    canonicalUnit,
    optional: false,
  };
}

function recipeOf(lines: Record<string, unknown>[], servings = 2, id = "recipe-1"): Recipe {
  return Recipe.parse({
    id,
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings,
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
  options: { computedAt?: string } = { computedAt: TS },
  servings = 2,
): Score {
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i] as const));
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const e of evidence) {
    const sid = e.subjectId ?? "";
    const list = evidenceByIngredientId.get(sid) ?? [];
    list.push(e);
    evidenceByIngredientId.set(sid, list);
  }
  return recipeHealthScore(
    { recipe: recipeOf(lines, servings), ingredientsById, evidenceByIngredientId },
    options,
  );
}

// Felles ingredienser (health@0.2.0, 5 forventede variabler):
//  A (sunn): fiber 5 (+20), protein 4 (+12) → health 82, confidence (2/5)*0.8 = 0.32
//  B (salt): salt 2 (−30) → health 20, confidence (1/5)*0.8 = 0.16
const A = ing("ing-a", { name: "Ingrediens A" });
const B = ing("ing-b", { name: "Ingrediens B" });
const A_EV = [nut("ing-a", "g_fiber", 5), nut("ing-a", "g_protein", 4)];
const B_EV = [nut("ing-b", "g_salt", 2)];

describe("recipeHealthScore (health-recipe@0.2.0)", () => {
  it("produserer en gyldig Score med riktig metadata", () => {
    const score = run([line("ing-a", "g", 100)], [A], A_EV);
    expect(() => Score.parse(score)).not.toThrow();
    expect(score.subjectType).toBe("recipe");
    expect(score.subjectId).toBe("recipe-1");
    expect(score.dimension).toBe("health");
    expect(score.basis).toBe("per_100g");
    expect(score.formulaVersion).toBe("health-recipe@0.2.0");
    expect(score.dataVersion).toBeDefined();
  });

  it("vekter to ingredienser etter masse", () => {
    const score = run([line("ing-a", "g", 100), line("ing-b", "g", 100)], [A, B], [...A_EV, ...B_EV]);
    // (100*82 + 100*20) / 200 = 51
    expect(score.value).toBeCloseTo(51, 6);
    // A: 2/5*0.8 = 0.32, B: 1/5*0.8 = 0.16 → massevektet 0.24; coverage 1 → 0.24
    expect(score.confidence).toBeCloseTo(0.24, 6);
  });

  it("høy-masse ingrediens påvirker skåren mer enn lav-masse", () => {
    const aHeavy = run([line("ing-a", "g", 300), line("ing-b", "g", 100)], [A, B], [...A_EV, ...B_EV]);
    const bHeavy = run([line("ing-a", "g", 100), line("ing-b", "g", 300)], [A, B], [...A_EV, ...B_EV]);
    expect(aHeavy.value).toBeGreaterThan(bHeavy.value);
    expect(aHeavy.value).toBeCloseTo(66.5, 6); // (300*82+100*20)/400
    expect(bHeavy.value).toBeCloseTo(35.5, 6); // (100*82+300*20)/400
  });

  it("ml-ingrediens med tetthet inngår korrekt (volum→masse)", () => {
    const c = ing("ing-c", { name: "Ingrediens C", density: 1.0 });
    const cEv = [nut("ing-c", "g_fiber", 5)]; // health 70
    const score = run([line("ing-c", "ml", 200)], [c], cEv); // 200 ml * 1.0 = 200 g
    expect(score.value).toBeCloseTo(70, 6);
    expect(score.explanation.factors).toHaveLength(1);
    expect(score.explanation.factors[0]?.weight).toBeCloseTo(1, 6);
  });

  it("ml-ingrediens uten tetthet gir unresolved og lavere confidence", () => {
    const dNoDensity = ing("ing-d", { name: "Ingrediens D" });
    const dWithDensity = ing("ing-d", { name: "Ingrediens D", density: 1.0 });
    const dEv = [nut("ing-d", "g_fiber", 5)];
    const lines = [line("ing-a", "g", 100), line("ing-d", "ml", 100)];

    const unresolved = run(lines, [A, dNoDensity], [...A_EV, ...dEv]);
    const resolved = run(lines, [A, dWithDensity], [...A_EV, ...dEv]);

    expect(unresolved.confidence).toBeLessThan(resolved.confidence);
    expect(unresolved.value).toBeCloseTo(82, 6); // bare A teller
    expect(unresolved.explanation.caveats.some((c) => c.includes("ing-d"))).toBe(true);
    expect(unresolved.explanation.caveats.some((c) => c.toLowerCase().includes("tetthet"))).toBe(true);
  });

  it("manglende ingrediens gir unresolved", () => {
    const score = run([line("ing-a", "g", 100), line("ing-mangler", "g", 100)], [A], A_EV);
    expect(score.value).toBeCloseTo(82, 6); // bare A
    expect(score.explanation.caveats.some((c) => c.includes("ing-mangler"))).toBe(true);
    expect(
      score.explanation.caveats.some((c) => c.toLowerCase().includes("ingrediensdata")),
    ).toBe(true);
  });

  it("manglende evidence gir lavere confidence", () => {
    const e = ing("ing-e", { name: "Ingrediens E" });
    const withoutEvidence = run([line("ing-e", "g", 100)], [e], []);
    const withEvidence = run([line("ing-a", "g", 100)], [A], A_EV);
    expect(withoutEvidence.confidence).toBeLessThan(withEvidence.confidence);
    expect(withoutEvidence.confidence).toBe(0);
  });

  it("ingen beregnbare ingredienser gir deterministisk baseline-skår", () => {
    const dNoDensity = ing("ing-d", { name: "Ingrediens D" });
    const score = run([line("ing-mangler", "g", 100), line("ing-d", "ml", 100)], [dNoDensity], []);
    expect(score.value).toBe(50);
    expect(score.confidence).toBe(0);
    expect(score.explanation.factors).toHaveLength(0);
    expect(
      score.explanation.caveats.some((c) => c.toLowerCase().includes("ingen ingredienser")),
    ).toBe(true);
  });

  it("explanation inneholder ingrediensbidrag, masser og forbehold", () => {
    const score = run([line("ing-a", "g", 100), line("ing-b", "g", 100)], [A, B], [...A_EV, ...B_EV]);
    const labels = score.explanation.factors.map((f) => f.label);
    expect(labels).toContain("Ingrediens A");
    expect(labels).toContain("Ingrediens B");
    expect(score.explanation.factors[0]?.note).toContain("g");
    expect(score.explanation.factors[0]?.weight).toBeDefined();
    expect(score.explanation.evidenceIds).toContain("ev-ing-a-g_fiber");
    expect(score.explanation.caveats.length).toBeGreaterThan(0);
  });

  it("computedAt: option respekteres, default er faktisk tidspunkt", () => {
    const withOption = run([line("ing-a", "g", 100)], [A], A_EV, { computedAt: TS });
    expect(withOption.computedAt).toBe(TS);
    const withDefault = run([line("ing-a", "g", 100)], [A], A_EV, {});
    expect(withDefault.computedAt).not.toBe(TS);
    expect(Number.isNaN(Date.parse(withDefault.computedAt))).toBe(false);
  });

  it("forklaringen inkluderer total masse og estimert porsjonsmasse", () => {
    // 200 g total / 4 porsjoner = 50 g per porsjon.
    const score = run(
      [line("ing-a", "g", 100), line("ing-b", "g", 100)],
      [A, B],
      [...A_EV, ...B_EV],
      { computedAt: TS },
      4,
    );
    expect(score.explanation.caveats.some((c) => c.includes("Total beregnet masse: 200.0 g"))).toBe(
      true,
    );
    expect(
      score.explanation.caveats.some((c) => c.includes("Estimert porsjonsmasse: 50.0 g")),
    ).toBe(true);
  });

  it("servings påvirker porsjonsmasse, men ikke per-100g-skåren", () => {
    const lines = [line("ing-a", "g", 100), line("ing-b", "g", 100)];
    const two = run(lines, [A, B], [...A_EV, ...B_EV], { computedAt: TS }, 2);
    const eight = run(lines, [A, B], [...A_EV, ...B_EV], { computedAt: TS }, 8);
    // Per-100g-skåren og confidence er uendret av servings.
    expect(eight.value).toBe(two.value);
    expect(eight.confidence).toBe(two.confidence);
    // Men porsjonsmassen i forklaringen endres (200/2 = 100 vs 200/8 = 25).
    expect(two.explanation.caveats.some((c) => c.includes("100.0 g per porsjon"))).toBe(true);
    expect(eight.explanation.caveats.some((c) => c.includes("25.0 g per porsjon"))).toBe(true);
  });

  it("uløst masse-linje gir caveat om ufullstendig porsjonsmasse", () => {
    const dNoDensity = ing("ing-d", { name: "Ingrediens D" });
    const score = run(
      [line("ing-a", "g", 100), line("ing-d", "ml", 100)],
      [A, dNoDensity],
      A_EV,
      { computedAt: TS },
      2,
    );
    // Bare a (100 g) teller → 100/2 = 50 g per porsjon, men ufullstendig.
    expect(
      score.explanation.caveats.some((c) => c.toLowerCase().includes("porsjonsmassen er ufullstendig")),
    ).toBe(true);
    expect(score.explanation.caveats.some((c) => c.includes("50.0 g per porsjon"))).toBe(true);
  });
});

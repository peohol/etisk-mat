import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import {
  estimateRecipeEnvironmentPerServing,
  hasClimateValue,
  hasEnvironmentCoverage,
} from "./index";

const TS = "2026-06-01T00:00:00.000Z";

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(id: string, opts: { density?: number } = {}): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    ...(opts.density !== undefined ? { densityGramPerMl: opts.density } : {}),
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function env(
  ingredientId: string,
  unit: string,
  value: number,
  basis: "per_100g" | "per_kg" = "per_100g",
): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-${ingredientId}-${unit}-${basis}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${unit} ${basis}`,
    dimension: "environment",
    value,
    valueUnit: unit,
    valueBasis: basis,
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

function recipeOf(lines: Record<string, unknown>[], servings = 2): Recipe {
  return Recipe.parse({
    id: "recipe-1",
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
  servings = 2,
  notApplicableIngredientIds?: ReadonlySet<string>,
) {
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i] as const));
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const e of evidence) {
    const sid = e.subjectId ?? "";
    const list = evidenceByIngredientId.get(sid) ?? [];
    list.push(e);
    evidenceByIngredientId.set(sid, list);
  }
  return estimateRecipeEnvironmentPerServing({
    recipe: recipeOf(lines, servings),
    ingredientsById,
    evidenceByIngredientId,
    notApplicableIngredientIds,
  });
}

describe("estimateRecipeEnvironmentPerServing", () => {
  it("beregner per-porsjon fra per-100g-verdi", () => {
    // 200 g × (2 / 100) = 4 kg_co2e totalt; / 2 porsjoner = 2 per porsjon.
    const r = run([line("a", "g", 200)], [ing("a")], [env("a", "kg_co2e", 2)], 2);
    expect(r.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(2, 6);
    expect(r.environmentPerServing.kg_co2e?.contributingLines).toBe(1);
    expect(r.environmentPerServing.kg_co2e?.complete).toBe(true);
    expect(r.massCoverage).toBeCloseTo(1, 6);
  });

  it("støtter per_kg-basis", () => {
    // 500 g × (4 / 1000) = 2 kg_co2e totalt; / 2 = 1 per porsjon.
    const r = run([line("a", "g", 500)], [ing("a")], [env("a", "kg_co2e", 4, "per_kg")], 2);
    expect(r.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(1, 6);
  });

  it("summerer flere ingredienser", () => {
    // a: 100 g × 1/100 = 1; b: 300 g × 2/100 = 6 → 7 totalt; / 2 = 3.5 per porsjon.
    const r = run(
      [line("a", "g", 100), line("b", "g", 300)],
      [ing("a"), ing("b")],
      [env("a", "l_water", 1), env("b", "l_water", 2)],
      2,
    );
    expect(r.environmentPerServing.l_water?.amountPerServing).toBeCloseTo(3.5, 6);
    expect(r.environmentPerServing.l_water?.complete).toBe(true);
  });

  it("ml + tetthet inngår i massegrunnlaget", () => {
    // 200 ml × 1.5 = 300 g; × (1/100) = 3; / 3 = 1 per porsjon.
    const r = run(
      [line("a", "ml", 200)],
      [ing("a", { density: 1.5 })],
      [env("a", "m2_land", 1)],
      3,
    );
    expect(r.totalResolvedMassGrams).toBeCloseTo(300, 6);
    expect(r.environmentPerServing.m2_land?.amountPerServing).toBeCloseTo(1, 6);
  });

  it("servings påvirker per-porsjon-mengdene", () => {
    const lines = [line("a", "g", 200)];
    const ingredients = [ing("a")];
    const evidence = [env("a", "kg_co2e", 2)];
    const two = run(lines, ingredients, evidence, 2); // 4 / 2 = 2
    const four = run(lines, ingredients, evidence, 4); // 4 / 4 = 1
    expect(two.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(2, 6);
    expect(four.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(1, 6);
  });

  it("summerer flere indikatorer (kg_co2e/l_water/m2_land)", () => {
    const r = run(
      [line("a", "g", 100)],
      [ing("a")],
      [env("a", "kg_co2e", 3), env("a", "l_water", 50), env("a", "m2_land", 2)],
      1,
    );
    expect(r.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(3, 6);
    expect(r.environmentPerServing.l_water?.amountPerServing).toBeCloseTo(50, 6);
    expect(r.environmentPerServing.m2_land?.amountPerServing).toBeCloseTo(2, 6);
    expect(r.complete).toBe(true);
  });

  it("manglende masse gir ufullstendig output og caveat", () => {
    const r = run(
      [line("a", "g", 100), line("b", "ml", 100)], // b uten tetthet
      [ing("a"), ing("b")],
      [env("a", "kg_co2e", 2)],
      2,
    );
    expect(r.complete).toBe(false);
    expect(r.massCoverage).toBeCloseTo(0.5, 6);
    expect(r.unresolvedMassLines).toHaveLength(1);
    expect(r.unresolvedMassLines[0]?.ingredientId).toBe("b");
    expect(r.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(1, 6); // bare a: 100×2/100 /2
    expect(r.caveats.some((c) => c.toLowerCase().includes("ufullstendig massegrunnlag"))).toBe(
      true,
    );
  });

  it("manglende bevis gir ufullstendig dekning uten å kaste", () => {
    const r = run(
      [line("a", "g", 100), line("b", "g", 100)],
      [ing("a"), ing("b")],
      [env("a", "kg_co2e", 2)], // b mangler bevis
      2,
    );
    expect(r.resolvedLines).toBe(2);
    expect(r.environmentPerServing.kg_co2e?.contributingLines).toBe(1);
    expect(r.environmentPerServing.kg_co2e?.complete).toBe(false);
    expect(r.environmentPerServing.l_water).toBeUndefined();
    expect(r.caveats.some((c) => c.includes("kg_co2e") && c.toLowerCase().includes("delsum"))).toBe(
      true,
    );
  });

  it("kaster ikke når ingen linje får masse", () => {
    const r = run([line("ukjent", "g", 100)], [], []);
    expect(r.resolvedLines).toBe(0);
    expect(r.environmentPerServing.kg_co2e).toBeUndefined();
    expect(r.complete).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ingen linjer fikk masse"))).toBe(true);
  });
});

describe("estimateRecipeEnvironmentPerServing – «ikke aktuelt» (regel a76136bb, ADR 20261214-0rc7)", () => {
  // Gresk salat-mønsteret (#620): 300 g vannmelon à 0,5 kg CO2e/kg = 0,15 kg; salt og pepper uten tall.
  const lines = [line("melon", "g", 300), line("salt", "g", 3), line("pepper", "g", 1.5)];
  const ingredients = [ing("melon"), ing("salt"), ing("pepper")];
  const evidence = [
    env("melon", "kg_co2e", 0.5, "per_kg"),
    env("melon", "l_water", 10, "per_kg"),
    env("melon", "m2_land", 1, "per_kg"),
  ];

  it("salt og pepper som «ikke aktuelt» gir komplett sum, uendret tall", () => {
    const r = run(lines, ingredients, evidence, 1, new Set(["salt", "pepper"]));
    expect(r.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(0.15, 9);
    expect(r.environmentPerServing.kg_co2e?.notApplicableLines).toBe(2);
    expect(r.environmentPerServing.kg_co2e?.complete).toBe(true);
    expect(r.massComplete).toBe(true);
    expect(r.complete).toBe(true);
  });

  it("uten avgjørelsen er samme sum et minstemål", () => {
    const r = run(lines, ingredients, evidence, 1);
    expect(r.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(0.15, 9);
    expect(r.environmentPerServing.kg_co2e?.complete).toBe(false);
    expect(r.complete).toBe(false);
  });

  it("en linje som mangler tall uten «ikke aktuelt» gir fortsatt minstemål", () => {
    const r = run(
      [...lines, line("dill", "g", 1.8)],
      [...ingredients, ing("dill")],
      evidence,
      1,
      new Set(["salt", "pepper"]),
    );
    expect(r.environmentPerServing.kg_co2e?.complete).toBe(false);
    expect(r.complete).toBe(false);
  });

  it("sier hvilke ingredienser klimatallet mangler, også når de har et avskogingsflagg (#750)", () => {
    const risk = EvidenceItem.parse({
      ...env("smor", "kg_co2e", 1),
      id: "ev-bio",
      value: 55,
      valueUnit: "biodiversity_risk",
      valueBasis: "absolute",
    });
    const r = run(
      [line("a", "g", 200), line("smor", "g", 100), line("salt", "g", 5), line("olje", "ml", 10)],
      [ing("a"), ing("smor"), ing("salt"), ing("olje")],
      [env("a", "kg_co2e", 2), risk],
      2,
      new Set(["salt"]),
    );
    expect(hasClimateValue([risk], "smor")).toBe(false);
    expect(r.missingClimateIngredientIds).toEqual(["smor", "olje"]);
    // 200 g × (2 / 100) / 2 porsjoner = 2: smøret er ikke gjettet på.
    expect(r.environmentPerServing.kg_co2e?.amountPerServing).toBeCloseTo(2, 6);
    expect(r.environmentPerServing.kg_co2e?.complete).toBe(false);
  });

  it("miljø er dekket først med både klimatall og økotoksisitet (#801)", () => {
    const climate = env("ost", "kg_co2e", 2);
    const ecotox = EvidenceItem.parse({ ...climate, id: "ev-tox", valueUnit: "ctue_ecotox" });
    expect(hasEnvironmentCoverage([climate, ecotox], "ost")).toBe(true);
    expect(hasEnvironmentCoverage([climate], "ost")).toBe(false);
    expect(hasEnvironmentCoverage([ecotox], "ost")).toBe(false);
  });

  it("en «ikke aktuelt»-linje uten masse hindrer ikke komplett sum", () => {
    const r = run(
      [line("melon", "g", 300), line("salt", "ml", 5)], // salt uten tetthet
      [ing("melon"), ing("salt")],
      evidence,
      1,
      new Set(["salt"]),
    );
    expect(r.unresolvedMassLines).toHaveLength(1);
    expect(r.massComplete).toBe(true);
    expect(r.environmentPerServing.kg_co2e?.complete).toBe(true);
  });
});

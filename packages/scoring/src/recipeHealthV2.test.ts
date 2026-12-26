import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe, Score } from "@etisk-mat/domain";
import { recipeHealthScoreV2 } from "./index";

const TS = "2026-06-21T00:00:00.000Z";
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
function ev(ingredientId: string, unit: string, value: number, confidence = 0.8): EvidenceItem {
  evSeq += 1;
  return EvidenceItem.parse({
    id: `ev-${evSeq}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${unit} (per_100g)`,
    dimension: "health",
    value,
    valueUnit: unit,
    valueBasis: "per_100g",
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
): Score | null {
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const item of evidence) {
    const key = item.subjectId ?? "";
    evidenceByIngredientId.set(key, [...(evidenceByIngredientId.get(key) ?? []), item]);
  }
  return recipeHealthScoreV2(
    {
      recipe: recipeOf(lines, servings),
      ingredientsById: new Map(ingredients.map((i) => [i.id, i] as const)),
      evidenceByIngredientId,
    },
    { computedAt: TS },
  );
}

/** Fullt makro-sett for en ingrediens (sunn plantevare). */
function fullMacros(id: string): EvidenceItem[] {
  return [
    ev(id, "kcal", 120),
    ev(id, "g_protein", 9),
    ev(id, "g_fat", 1),
    ev(id, "g_carbohydrate", 20),
    ev(id, "g_fiber", 8),
    ev(id, "g_saturated_fat", 0.2),
    ev(id, "g_salt", 0.05),
    ev(id, "g_total_sugar", 1),
  ];
}

describe("recipeHealthScoreV2 (health-recipe@1.3.0)", () => {
  it("gir en gyldig Score med riktig versjon/dimensjon/grunnlag", () => {
    const score = run([gLine("a", 100)], [ing("a")], fullMacros("a"));
    expect(score).not.toBeNull();
    expect(() => Score.parse(score!)).not.toThrow();
    expect(score!.subjectType).toBe("recipe");
    expect(score!.dimension).toBe("health");
    expect(score!.basis).toBe("per_100g");
    expect(score!.formulaVersion).toBe("health-recipe@1.3.0");
  });

  it("beregnes fra MASSEVEKTET næringsprofil, ikke naivt snitt av ingrediensskårer", () => {
    // Linje a (300 g, mye fiber) + linje b (100 g, lite fiber). Massevektet rettens fiber/100 g =
    // (8×3 + 1×1)/4 = 6.25 g/100 g – nærmere a enn et naivt 50/50-snitt (4.5).
    const score = run(
      [gLine("a", 300), gLine("b", 100)],
      [ing("a"), ing("b")],
      [
        ...fullMacros("a"),
        ev("b", "kcal", 120),
        ev("b", "g_protein", 9),
        ev("b", "g_fat", 1),
        ev("b", "g_carbohydrate", 20),
        ev("b", "g_fiber", 1),
        ev("b", "g_saturated_fat", 0.2),
        ev("b", "g_salt", 0.05),
        ev("b", "g_total_sugar", 1),
      ],
    );
    const fiberNote =
      score!.explanation.factors.find((f) => f.label === "Gunstig næringstetthet")?.note ?? "";
    expect(fiberNote).toContain("6.25");
  });

  it("profilen normaliseres mot DEKKET masse (udekkede linjer antas ikke null)", () => {
    // Linje a (100 g) har fiber 10; linje b (300 g) mangler ALLE næringsbevis → profilen for a's
    // enheter = a's verdier (ikke fortynnet av b).
    const score = run(
      [gLine("a", 100), gLine("b", 300)],
      [ing("a"), ing("b")],
      [ev("a", "g_fiber", 10), ev("a", "g_protein", 9), ev("a", "kcal", 120)],
    );
    const fiberNote =
      score!.explanation.factors.find((f) => f.label === "Gunstig næringstetthet")?.note ?? "";
    expect(fiberNote).toContain("10");
  });

  it("får lavere confidence ved ufullstendig masse (uløst stk-linje)", () => {
    const stkLine = { ingredientId: "b", displayQuantity: 1, displayUnit: "stk", optional: false };
    const full = run([gLine("a", 100)], [ing("a")], fullMacros("a"));
    const partial = run([gLine("a", 100), stkLine], [ing("a"), ing("b")], fullMacros("a"));
    expect(partial!.confidence).toBeLessThan(full!.confidence);
    expect(partial!.explanation.caveats.some((c) => c.includes("vekten mangler: b"))).toBe(true);
    expect(full!.explanation.caveats.some((c) => c.includes("vekten mangler"))).toBe(false);
  });

  it("får lavere confidence når næringsdata mangler (delvis profil)", () => {
    const full = run([gLine("a", 100)], [ing("a")], fullMacros("a"));
    const sparse = run(
      [gLine("a", 100)],
      [ing("a")],
      [ev("a", "g_fiber", 8), ev("a", "g_protein", 9), ev("a", "kcal", 120)],
    );
    expect(sparse!.confidence).toBeLessThan(full!.confidence);
  });

  it("bruker per-porsjon-salt når porsjonsgrunnlag finnes (ingen utelatelses-caveat)", () => {
    const score = run([gLine("a", 100)], [ing("a")], fullMacros("a"));
    const burdenNote =
      score!.explanation.factors.find((f) => f.label === "Uheldig næringsbelastning")?.note ?? "";
    expect(burdenNote).toContain("porsjon");
    expect(
      score!.explanation.caveats.some((c) => c.includes("Per-porsjon-komponenter er utelatt")),
    ).toBe(false);
  });

  it("legger caveat når per-porsjon-komponenter ikke kan brukes (mangler saltdata)", () => {
    // Uten salt kan ingen per-porsjon-komponent beregnes → caveat, kun per-100-g/per-100-kcal brukt.
    const score = run(
      [gLine("a", 100)],
      [ing("a")],
      [
        ev("a", "kcal", 120),
        ev("a", "g_protein", 9),
        ev("a", "g_fat", 1),
        ev("a", "g_carbohydrate", 20),
        ev("a", "g_fiber", 8),
        ev("a", "g_saturated_fat", 0.2),
        ev("a", "g_total_sugar", 1),
      ],
    );
    expect(score).not.toBeNull();
    expect(
      score!.explanation.caveats.some((c) => c.includes("Per-porsjon-komponenter er utelatt")),
    ).toBe(true);
  });

  it("bruker totalt sukker som proxy med caveat når tilsatt sukker mangler", () => {
    const score = run([gLine("a", 100)], [ing("a")], fullMacros("a"));
    expect(score!.explanation.caveats.some((c) => c.toLowerCase().includes("proxy"))).toBe(true);
  });

  it("returnerer null når ingen masse kan løses (retten holdes ikke tilbake andre steder)", () => {
    const stkLine = { ingredientId: "a", displayQuantity: 1, displayUnit: "stk", optional: false };
    const score = run([stkLine], [ing("a")], fullMacros("a"));
    expect(score).toBeNull();
  });
});

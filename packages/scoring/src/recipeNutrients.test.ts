import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import {
  closedGapsForRecipe,
  energyBaseForScaling,
  estimateRecipeNutrientsPerServing,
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

function ing(
  id: string,
  opts: { density?: number; category?: Ingredient["category"] } = {},
): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: opts.category ?? "annet",
    ...(opts.density !== undefined ? { densityGramPerMl: opts.density } : {}),
    evidenceIds: [],
    isExampleData: true,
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
  return estimateRecipeNutrientsPerServing({
    recipe: recipeOf(lines, servings),
    ingredientsById,
    evidenceByIngredientId,
    notApplicableIngredientIds,
  });
}

describe("estimateRecipeNutrientsPerServing", () => {
  it("beregner per-porsjon fra per-100g-verdi", () => {
    // 200 g × (2 g/100 g) = 4 g salt totalt; / 2 porsjoner = 2 g per porsjon.
    const r = run([line("a", "g", 200)], [ing("a")], [nut("a", "g_salt", 2)], 2);
    expect(r.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(2, 6);
    expect(r.nutrientsPerServing.g_salt?.contributingLines).toBe(1);
    expect(r.nutrientsPerServing.g_salt?.complete).toBe(true);
    expect(r.massCoverage).toBeCloseTo(1, 6);
    expect(r.totalResolvedMassGrams).toBeCloseTo(200, 6);
    expect(r.estimatedServingMassGrams).toBeCloseTo(100, 6);
  });

  it("summerer flere ingredienser", () => {
    // a: 100 g × 1 = 1 g; b: 300 g × 2 = 6 g → 7 g totalt; / 2 = 3.5 g per porsjon.
    const r = run(
      [line("a", "g", 100), line("b", "g", 300)],
      [ing("a"), ing("b")],
      [nut("a", "g_salt", 1), nut("b", "g_salt", 2)],
      2,
    );
    expect(r.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(3.5, 6);
    expect(r.nutrientsPerServing.g_salt?.contributingLines).toBe(2);
    expect(r.nutrientsPerServing.g_salt?.complete).toBe(true);
    expect(r.complete).toBe(false); // bare g_salt finnes; øvrige næringsstoff mangler
  });

  it("ml + tetthet inngår i massegrunnlaget", () => {
    // 200 ml × 1.5 = 300 g; × (1 g/100 g) = 3 g; / 3 = 1 g per porsjon.
    const r = run([line("a", "ml", 200)], [ing("a", { density: 1.5 })], [nut("a", "g_salt", 1)], 3);
    expect(r.totalResolvedMassGrams).toBeCloseTo(300, 6);
    expect(r.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(1, 6);
  });

  it("servings påvirker per-porsjon-mengdene", () => {
    const lines = [line("a", "g", 200)];
    const ingredients = [ing("a")];
    const evidence = [nut("a", "g_salt", 2)];
    const two = run(lines, ingredients, evidence, 2); // 4 g / 2 = 2
    const four = run(lines, ingredients, evidence, 4); // 4 g / 4 = 1
    expect(two.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(2, 6);
    expect(four.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(1, 6);
  });

  it("summerer flere næringsstoff (fiber/protein/salt)", () => {
    const r = run(
      [line("a", "g", 100)],
      [ing("a")],
      [nut("a", "g_fiber", 5), nut("a", "g_protein", 3), nut("a", "g_salt", 1)],
      1,
    );
    expect(r.nutrientsPerServing.g_fiber?.gramsPerServing).toBeCloseTo(5, 6);
    expect(r.nutrientsPerServing.g_protein?.gramsPerServing).toBeCloseTo(3, 6);
    expect(r.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(1, 6);
  });

  it("summerer fett og karbohydrat (utvidet næringspanel)", () => {
    // 200 g × 10/100 = 20 g fett totalt; / 2 = 10. 200 × 30/100 = 60 g karbo; / 2 = 30.
    const r = run(
      [line("a", "g", 200)],
      [ing("a")],
      [nut("a", "g_fat", 10), nut("a", "g_carbohydrate", 30)],
      2,
    );
    expect(r.nutrientsPerServing.g_fat?.gramsPerServing).toBeCloseTo(10, 6);
    expect(r.nutrientsPerServing.g_carbohydrate?.gramsPerServing).toBeCloseTo(30, 6);
  });

  it("summerer energi (kcal/kJ) i eget felt, uten å påvirke complete", () => {
    // 100 g × 250/100 = 250 kcal; / 1 = 250 per porsjon. kJ: 100 × 1046/100 = 1046; / 1 = 1046.
    const r = run(
      [line("a", "g", 100)],
      [ing("a")],
      [
        nut("a", "g_fiber", 1),
        nut("a", "g_protein", 2),
        nut("a", "g_salt", 0.5),
        nut("a", "g_sugar", 3),
        nut("a", "g_saturated_fat", 1),
        nut("a", "kcal", 250),
        nut("a", "kJ", 1046),
      ],
      1,
    );
    expect(r.energyPerServing.kcal?.amountPerServing).toBeCloseTo(250, 6);
    expect(r.energyPerServing.kJ?.amountPerServing).toBeCloseTo(1046, 6);
    expect(r.energyPerServing.kcal?.complete).toBe(true);
    // Kjernesettet er fullt dekket → complete; energi ligger i eget felt.
    expect(r.complete).toBe(true);
  });

  it("energi rapporterer dekket masse (coveredMassGrams) for energidekning", () => {
    // a (100 g) har kcal-bevis, b (300 g) har ikke → dekket masse = 100 av 400 g.
    const r = run(
      [line("a", "g", 100), line("b", "g", 300)],
      [ing("a"), ing("b")],
      [nut("a", "kcal", 250)],
      1,
    );
    expect(r.energyPerServing.kcal?.coveredMassGrams).toBeCloseTo(100, 6);
    expect(r.totalResolvedMassGrams).toBeCloseTo(400, 6);
    expect(r.energyPerServing.kcal?.complete).toBe(false);
  });

  it("ingen energibevis gir tomt energyPerServing uten å påvirke complete", () => {
    const r = run(
      [line("a", "g", 100)],
      [ing("a")],
      [
        nut("a", "g_fiber", 1),
        nut("a", "g_protein", 2),
        nut("a", "g_salt", 0.5),
        nut("a", "g_sugar", 3),
        nut("a", "g_saturated_fat", 1),
      ],
      1,
    );
    expect(r.energyPerServing.kcal).toBeUndefined();
    expect(r.energyPerServing.kJ).toBeUndefined();
    expect(r.complete).toBe(true);
    expect(r.caveats.some((c) => c.includes("kcal"))).toBe(false);
  });

  it("supplerende makroer (fett/karbo) påvirker ikke complete for kjernesettet", () => {
    // Full dekning av de fem kjernenæringsstoffene, men ingen fett/karbo → fortsatt complete,
    // og ingen «mangler bevis»-caveat for de supplerende makroene.
    const r = run(
      [line("a", "g", 100)],
      [ing("a")],
      [
        nut("a", "g_fiber", 1),
        nut("a", "g_protein", 2),
        nut("a", "g_salt", 0.5),
        nut("a", "g_sugar", 3),
        nut("a", "g_saturated_fat", 1),
      ],
      1,
    );
    expect(r.complete).toBe(true);
    expect(r.nutrientsPerServing.g_fat).toBeUndefined();
    expect(r.nutrientsPerServing.g_carbohydrate).toBeUndefined();
    expect(r.caveats.some((c) => c.includes("g_fat"))).toBe(false);
    expect(r.caveats.some((c) => c.includes("g_carbohydrate"))).toBe(false);
  });

  it("manglende masse gir ufullstendig output og caveat", () => {
    // b er ml uten tetthet → uløst masse.
    const r = run(
      [line("a", "g", 100), line("b", "ml", 100)],
      [ing("a"), ing("b")],
      [nut("a", "g_salt", 2)],
      2,
    );
    expect(r.complete).toBe(false);
    expect(r.massCoverage).toBeCloseTo(0.5, 6);
    expect(r.resolvedLines).toBe(1);
    expect(r.unresolvedMassLines).toHaveLength(1);
    expect(r.unresolvedMassLines[0]?.ingredientId).toBe("b");
    expect(r.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(1, 6); // bare a: 100/100*2 /2
    expect(r.caveats.some((c) => c.toLowerCase().includes("ufullstendig massegrunnlag"))).toBe(
      true,
    );
  });

  it("manglende EvidenceItem gir ufullstendig næringsdekning uten å kaste", () => {
    // a har salt-bevis, b har ingen bevis. Begge har masse.
    const r = run(
      [line("a", "g", 100), line("b", "g", 100)],
      [ing("a"), ing("b")],
      [nut("a", "g_salt", 2)],
      2,
    );
    expect(r.resolvedLines).toBe(2);
    expect(r.nutrientsPerServing.g_salt?.contributingLines).toBe(1);
    expect(r.nutrientsPerServing.g_salt?.complete).toBe(false);
    expect(r.nutrientsPerServing.g_sugar).toBeUndefined();
    expect(r.caveats.some((c) => c.includes("g_salt") && c.toLowerCase().includes("delsum"))).toBe(
      true,
    );
  });

  it("summerer mikronæring (mg/µg) i eget felt, uten å påvirke complete", () => {
    // 200 g × 2 mg/100 g = 4 mg jern; / 2 = 2 mg per porsjon. Folat: 200 × 50/100 = 100 µg; / 2 = 50.
    const r = run(
      [line("a", "g", 200)],
      [ing("a")],
      [nut("a", "mg_iron", 2), nut("a", "µg_folate", 50)],
      2,
    );
    expect(r.micronutrientsPerServing.mg_iron?.amountPerServing).toBeCloseTo(2, 6);
    expect(r.micronutrientsPerServing.mg_iron?.physicalUnit).toBe("mg");
    expect(r.micronutrientsPerServing.mg_iron?.complete).toBe(true);
    expect(r.micronutrientsPerServing.µg_folate?.amountPerServing).toBeCloseTo(50, 6);
    expect(r.micronutrientsPerServing.µg_folate?.physicalUnit).toBe("µg");
    // Mikronæring er supplerende: tilstedeværelse (uten kjernemakroer) gjør ikke resultatet complete.
    expect(r.complete).toBe(false);
  });

  it("manglende mikronæring gir tomt felt uten caveat (supplerende)", () => {
    const r = run([line("a", "g", 100)], [ing("a")], [nut("a", "g_salt", 1)], 1);
    expect(r.micronutrientsPerServing.mg_iron).toBeUndefined();
    expect(r.caveats.some((c) => c.toLowerCase().includes("mikronæring"))).toBe(false);
  });

  it("delvis dekket mikronæring gir delsum + caveat", () => {
    // a har jern, b har ikke. Begge har masse → jern er delsum (1 av 2 linjer).
    const r = run(
      [line("a", "g", 100), line("b", "g", 100)],
      [ing("a"), ing("b")],
      [nut("a", "mg_iron", 4)],
      2,
    );
    expect(r.micronutrientsPerServing.mg_iron?.contributingLines).toBe(1);
    expect(r.micronutrientsPerServing.mg_iron?.complete).toBe(false);
    expect(r.micronutrientsPerServing.mg_iron?.amountPerServing).toBeCloseTo(2, 6); // 100/100*4 /2
    expect(
      r.caveats.some(
        (c) => c.toLowerCase().includes("mikronæring") && c.toLowerCase().includes("delsum"),
      ),
    ).toBe(true);
  });

  it("kaster ikke når ingen linje får masse", () => {
    const r = run([line("ukjent", "g", 100)], [], []);
    expect(r.resolvedLines).toBe(0);
    expect(r.totalResolvedMassGrams).toBe(0);
    expect(r.nutrientsPerServing.g_salt).toBeUndefined();
    expect(r.complete).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ingen linjer fikk masse"))).toBe(true);
  });
});

describe("næring «ikke aktuelt» (#884)", () => {
  // 100 g × 200 kcal/100 g = 200 kcal. Sukkerkuløren (2,875 g) har ingen næringstall.
  const lines = [line("mat", "g", 100), line("sukkerkulor", "g", 2.875)];
  const ingredients = [ing("mat"), ing("sukkerkulor")];
  const evidence = [nut("mat", "kcal", 200), nut("mat", "g_salt", 1)];
  const notApplicable = new Set(["sukkerkulor"]);

  it("teller som dekket med bidrag 0, så energien i de andre linjene ikke skaleres opp", () => {
    const r = run(lines, ingredients, evidence, 1, notApplicable);
    expect(r.energyPerServing.kcal).toMatchObject({
      amountPerServing: 200,
      contributingLines: 1,
      notApplicableLines: 1,
      complete: true,
    });
    expect(r.nutrientsPerServing.g_salt).toMatchObject({ gramsPerServing: 1, complete: true });
    expect(energyBaseForScaling(r)).toEqual({ baseKcalPerServing: 200, isEstimate: false });
  });

  it("uten avgjørelsen er linjen fortsatt «mangler», og grunnlaget er et anslag", () => {
    const r = run(lines, ingredients, evidence, 1);
    expect(r.energyPerServing.kcal?.complete).toBe(false);
    // 200 ÷ (100 ÷ 102,875) = 205,75.
    const base = energyBaseForScaling(r);
    expect(base?.baseKcalPerServing).toBeCloseTo(205.75, 6);
    expect(base?.isEstimate).toBe(true);
  });

  it("skjuler ikke at en annen linje mangler næringstall", () => {
    const r = run(
      [...lines, line("ukjent", "g", 5)],
      [...ingredients, ing("ukjent")],
      evidence,
      1,
      notApplicable,
    );
    expect(r.energyPerServing.kcal?.complete).toBe(false);
    // Bare de 5 grammene mangler: 200 ÷ (102,875 ÷ 107,875) = 209,7205…
    expect(energyBaseForScaling(r)?.baseKcalPerServing).toBeCloseTo(209.720535, 5);
    expect(energyBaseForScaling(r)?.isEstimate).toBe(true);
  });

  it("en linje uten masse hindrer ikke et fullt grunnlag når næring er «ikke aktuelt»", () => {
    const unweighed = [line("mat", "g", 100), line("sukkerkulor", "ml", 500)];
    const without = run(unweighed, ingredients, evidence, 1);
    expect(without.massComplete).toBe(false);
    expect(energyBaseForScaling(without)).toBeNull();
    const r = run(unweighed, ingredients, evidence, 1, notApplicable);
    expect(r.massComplete).toBe(true);
    expect(energyBaseForScaling(r)).toEqual({ baseKcalPerServing: 200, isEstimate: false });
  });
});

describe("«ikke aktuelt» for sauser og smakstilsetninger gjelder bare smaksmengder (#890)", () => {
  const evidence = [nut("mat", "kcal", 200), nut("mat", "g_salt", 1)];
  const notApplicable = new Set(["sennep"]);
  /** 100 g mat og sennep: 1 ts = 5 ml, 1 ss = 15 ml. */
  const dish = (
    sennep: Record<string, unknown>[],
    opts: Parameters<typeof ing>[1] = { density: 1.05, category: "sauser_smakstilsetninger" },
  ) =>
    run(
      [line("mat", "g", 100), ...sennep],
      [ing("mat"), ing("sennep", opts)],
      evidence,
      1,
      notApplicable,
    );
  const isComplete = (r: ReturnType<typeof run>) =>
    r.massComplete &&
    r.energyPerServing.kcal?.complete === true &&
    r.nutrientsPerServing.g_salt?.complete === true;

  it("teller som 0 til og med 1 ss, og som manglende over", () => {
    expect(isComplete(dish([line("sennep", "ml", 5)]))).toBe(true);
    expect(isComplete(dish([line("sennep", "ml", 15)]))).toBe(true);
    expect(isComplete(dish([line("sennep", "g", 15)]))).toBe(true);
    expect(isComplete(dish([line("sennep", "ml", 30)]))).toBe(false);
    expect(isComplete(dish([line("sennep", "g", 16)]))).toBe(false);
  });

  it("summerer linjene med samme ingrediens", () => {
    expect(isComplete(dish([line("sennep", "ml", 10), line("sennep", "ml", 10)]))).toBe(false);
  });

  it("uten tetthet gjelder samme grense, så 2 ss uten vekt blir ikke skjult", () => {
    const noDensity = { category: "sauser_smakstilsetninger" } as const;
    expect(isComplete(dish([line("sennep", "ml", 5)], noDensity))).toBe(true);
    expect(isComplete(dish([line("sennep", "ml", 30)], noDensity))).toBe(false);
  });

  it("en linje uten mengde er uendret", () => {
    const toTaste = { ingredientId: "sennep", unspecifiedQuantity: true, optional: false };
    expect(isComplete(dish([toTaste]))).toBe(true);
    expect(isComplete(dish([toTaste, line("sennep", "ml", 30)]))).toBe(false);
  });

  it("hullet er avklart i oppskriften etter samme grense, også gjennom en underoppskrift (#938)", () => {
    const keys = new Set(["sennep::nutrition", "sennep::price", "mat::environment"]);
    const sauce = ing("sennep", { density: 1.05, category: "sauser_smakstilsetninger" });
    const ingredientsById = new Map([sauce, ing("mat", { density: 1 })].map((i) => [i.id, i]));
    const closed = (lines: Record<string, unknown>[], sub?: Recipe) =>
      closedGapsForRecipe(recipeOf(lines, 1), keys, {
        recipesById: new Map(sub ? [[sub.id, sub]] : []),
        ingredientsById,
      });
    const toTaste = { ingredientId: "sennep", unspecifiedQuantity: true, optional: false };
    expect(closed([line("sennep", "ml", 5)])).toEqual(keys);
    expect(closed([toTaste])).toEqual(keys);
    // 50 ml er mer enn 1 ss: næringen er åpen, men klima og pris er uendret.
    const open = new Set(["sennep::price", "mat::environment"]);
    expect(closed([line("sennep", "ml", 50)])).toEqual(open);
    // 200 g av en underoppskrift som er 40 g sennep av 200 g.
    const dressing = {
      ...recipeOf([line("sennep", "g", 40), line("mat", "g", 160)], 1),
      id: "dressing",
    };
    const linked = { ...line("mat", "g", 200), subRecipeId: "dressing" };
    expect(closed([linked], dressing)).toEqual(open);
  });

  it("andre kategorier er uendret", () => {
    expect(isComplete(dish([line("sennep", "ml", 30)], { density: 1.05 }))).toBe(true);
  });
});

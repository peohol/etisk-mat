import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe, type EdiblePriceInput } from "@etisk-mat/domain";
import { estimateRecipePricePerServing, type RecipePriceInput } from "./index";

const TS = "2026-06-01T00:00:00.000Z";

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(id: string, opts: { density?: number; edibleFraction?: number } = {}): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    ...(opts.density !== undefined ? { densityGramPerMl: opts.density } : {}),
    ...(opts.edibleFraction !== undefined ? { edibleFraction: opts.edibleFraction } : {}),
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function price(
  ingredientId: string,
  value: number,
  basis: "per_100g" | "per_kg" = "per_100g",
): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-${ingredientId}-nok-${basis}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `pris ${basis}`,
    dimension: "price",
    value,
    valueUnit: "nok",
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
  options: Pick<RecipePriceInput, "notApplicableIngredientIds" | "priceByIngredientId"> = {},
) {
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i] as const));
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const e of evidence) {
    const sid = e.subjectId ?? "";
    const list = evidenceByIngredientId.get(sid) ?? [];
    list.push(e);
    evidenceByIngredientId.set(sid, list);
  }
  return estimateRecipePricePerServing({
    recipe: recipeOf(lines, servings),
    ingredientsById,
    evidenceByIngredientId,
    soldFractionByFoodId: new Map(),
    ...options,
  });
}

describe("estimateRecipePricePerServing", () => {
  it("beregner kostnad per porsjon fra per-100g-pris", () => {
    // 200 g × (5 / 100) = 10 nok totalt; / 2 porsjoner = 5 per porsjon.
    const r = run([line("a", "g", 200)], [ing("a")], [price("a", 5)], 2);
    expect(r.price?.nokPerServing).toBeCloseTo(5, 6);
    expect(r.price?.contributingLines).toBe(1);
    expect(r.price?.complete).toBe(true);
    expect(r.complete).toBe(true);
  });

  it("støtter per_kg-basis", () => {
    // 500 g × (40 / 1000) = 20 nok totalt; / 2 = 10 per porsjon.
    const r = run([line("a", "g", 500)], [ing("a")], [price("a", 40, "per_kg")], 2);
    expect(r.price?.nokPerServing).toBeCloseTo(10, 6);
  });

  it("gir en forklarbar per-ingrediens-oppdeling (lineItems)", () => {
    // a: 100 g × 2/100 = 2 nok; b: 300 g × 1/100 = 3 nok; / 2 porsjoner.
    const r = run(
      [line("a", "g", 100), line("b", "g", 300)],
      [ing("a"), ing("b")],
      [price("a", 2), price("b", 1)],
      2,
    );
    expect(r.lineItems).toHaveLength(2);
    const a = r.lineItems.find((i) => i.ingredientId === "a");
    expect(a).toMatchObject({ grams: 100, nokPerKg: 20, costTotalNok: 2, costPerServingNok: 1 });
    // Summen av per-porsjon-bidragene = totalt kr/porsjon.
    const sum = r.lineItems.reduce((acc, i) => acc + i.costPerServingNok, 0);
    expect(sum).toBeCloseTo(r.price?.nokPerServing ?? 0, 6);
  });

  it("summerer flere ingredienser", () => {
    // a: 100 g × 2/100 = 2; b: 300 g × 1/100 = 3 → 5 nok; / 2 = 2.5 per porsjon.
    const r = run(
      [line("a", "g", 100), line("b", "g", 300)],
      [ing("a"), ing("b")],
      [price("a", 2), price("b", 1)],
      2,
    );
    expect(r.price?.nokPerServing).toBeCloseTo(2.5, 6);
    expect(r.price?.complete).toBe(true);
  });

  it("servings påvirker kostnaden per porsjon", () => {
    const lines = [line("a", "g", 200)];
    const ingredients = [ing("a")];
    const evidence = [price("a", 5)];
    expect(run(lines, ingredients, evidence, 2).price?.nokPerServing).toBeCloseTo(5, 6);
    expect(run(lines, ingredients, evidence, 5).price?.nokPerServing).toBeCloseTo(2, 6);
  });

  it("ml + tetthet inngår i massegrunnlaget", () => {
    // 200 ml × 0.9 = 180 g; × (10/1000) = 1.8 nok; / 2 = 0.9 per porsjon.
    const r = run(
      [line("a", "ml", 200)],
      [ing("a", { density: 0.9 })],
      [price("a", 10, "per_kg")],
      2,
    );
    expect(r.totalResolvedMassGrams).toBeCloseTo(180, 6);
    expect(r.price?.nokPerServing).toBeCloseTo(0.9, 6);
  });

  it("manglende masse gir delsum og caveat når resten av retten er dekket", () => {
    // a: 1000 g × 2 kr/100 g = 20 kr. b: 10 ml uten tetthet ⇒ øvre grense 10 × 2 = 20 g.
    // Massedekning etter vekt 1000 / 1020 = 98 % ≥ 90 %, så delsummen vises: 20 kr / 2 = 10 kr.
    const r = run(
      [line("a", "g", 1000), line("b", "ml", 10)], // b uten tetthet
      [ing("a"), ing("b")],
      [price("a", 2), price("b", 3)],
      2,
    );
    expect(r.complete).toBe(false);
    expect(r.massCoverage).toBeCloseTo(0.5, 6);
    expect(r.unresolvedMassLines[0]?.ingredientId).toBe("b");
    expect(r.price?.nokPerServing).toBeCloseTo(10, 6);
    expect(r.missingPriceIngredientIds).toEqual(["b"]);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ufullstendig massegrunnlag"))).toBe(
      true,
    );
  });

  it("manglende prisbevis på en liten linje gir delsum uten å kaste", () => {
    // a: 950 g × 2 kr/100 g = 19 kr; b (50 g) mangler pris. Prisdekning 950 / 1000 = 95 % ⇒ 19 / 2 = 9,5.
    const r = run(
      [line("a", "g", 950), line("b", "g", 50)],
      [ing("a"), ing("b")],
      [price("a", 2)], // b mangler pris
      2,
    );
    expect(r.resolvedLines).toBe(2);
    expect(r.priceMassCoverage).toBeCloseTo(0.95, 6);
    expect(r.price?.nokPerServing).toBeCloseTo(9.5, 6);
    expect(r.price?.contributingLines).toBe(1);
    expect(r.price?.complete).toBe(false);
    expect(r.caveats.some((c) => c.includes("nok") && c.toLowerCase().includes("delsum"))).toBe(
      true,
    );
  });

  it("for lav prisdekning gir «mangler», ikke en delsum (ADR 20261214-0rc7)", () => {
    // Tzatziki-mønsteret (#621): bare 108 av 1 118 g har pris (9,7 %). Ingen kr/porsjon.
    const r = run(
      [line("yoghurt", "g", 360), line("agurk", "g", 650), line("olje", "g", 108)],
      [ing("yoghurt"), ing("agurk"), ing("olje")],
      [price("olje", 15)],
      4,
    );
    expect(r.priceMassCoverage).toBeCloseTo(108 / 1118, 6);
    expect(r.price).toBeUndefined();
    expect(r.complete).toBe(false);
    expect(r.missingPriceIngredientIds).toEqual(["yoghurt", "agurk"]);
    // Linjen som har pris, er fortsatt et faktum per linje.
    expect(r.lineItems.map((li) => li.ingredientId)).toEqual(["olje"]);
    expect(r.caveats.some((c) => c.includes("for lav prisdekning"))).toBe(true);
  });

  it("terskelen er inkludert: nøyaktig 90 % prisdekning gir pris", () => {
    const r = run(
      [line("a", "g", 900), line("b", "g", 100)],
      [ing("a"), ing("b")],
      [price("a", 1)],
      1,
    );
    expect(r.priceMassCoverage).toBeCloseTo(0.9, 9);
    // 900 g × 1 kr/100 g = 9 kr.
    expect(r.price?.nokPerServing).toBeCloseTo(9, 6);
  });

  it("ingen prisbevis i det hele tatt gir ingen kostnad + caveat", () => {
    const r = run([line("a", "g", 100)], [ing("a")], [], 2);
    expect(r.price).toBeUndefined();
    expect(r.complete).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ingen prisbevis"))).toBe(true);
  });

  it("kaster ikke når ingen linje får masse", () => {
    const r = run([line("ukjent", "g", 100)], [], []);
    expect(r.resolvedLines).toBe(0);
    expect(r.price).toBeUndefined();
    expect(r.complete).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ingen linjer fikk masse"))).toBe(true);
  });
});

describe("comparableNokPerServing", () => {
  it("mangler når en vare med oppgitt mengde er uten pris, også over 90 %", () => {
    const known = [line("a", "g", 950)];
    const ingredients = [ing("a"), ing("safran")];
    const partial = run([...known, line("safran", "g", 50)], ingredients, [price("a", 3)]);
    // 950 g × 3/100 = 28,50 kr; / 2 porsjoner. Prisen vises, men er et minstemål.
    expect(partial.price?.nokPerServing).toBeCloseTo(14.25, 10);
    expect(partial.comparableNokPerServing).toBeUndefined();

    const full = run(known, ingredients, [price("a", 3)]);
    expect(full.comparableNokPerServing).toBeCloseTo(14.25, 10);
    // «Etter smak» har ingen pris å savne.
    const toTaste = { ingredientId: "safran", unspecifiedQuantity: true, optional: false };
    expect(
      run([...known, toTaste], ingredients, [price("a", 3)]).comparableNokPerServing,
    ).toBeCloseTo(14.25, 10);
    // Oppgitt i stykk uten vekt: ukjent hvor mye, og derfor ukjent pris.
    const pieces = {
      ingredientId: "safran",
      displayQuantity: 1,
      displayUnit: "stk",
      optional: false,
    };
    expect(
      run([...known, pieces], ingredients, [price("a", 3)]).comparableNokPerServing,
    ).toBeUndefined();
    // Bare vann koster 0, og 0 er ikke en pris å rangere etter.
    const water = run([line("a", "g", 500)], ingredients, [], 2, {
      notApplicableIngredientIds: new Set(["a"]),
    });
    expect(water.comparableNokPerServing).toBeUndefined();
  });
});

describe("estimateRecipePricePerServing – «ikke aktuelt» (springvann)", () => {
  it("vann koster 0, teller som dekket og gjør ikke summen til et minstemål", () => {
    // Linsesuppe-mønsteret: 1000 g vann + 200 g linser à 3 kr/100 g = 6 kr; 6 / 2 = 3 kr per porsjon.
    const r = run(
      [line("vann", "g", 1000), line("linser", "g", 200)],
      [ing("vann"), ing("linser")],
      [price("linser", 3)],
      2,
      { notApplicableIngredientIds: new Set(["vann"]) },
    );
    expect(r.priceMassCoverage).toBeCloseTo(1, 9);
    expect(r.price?.nokPerServing).toBeCloseTo(3, 6);
    expect(r.price?.complete).toBe(true);
    expect(r.complete).toBe(true);
    expect(r.missingPriceIngredientIds).toEqual([]);
  });
});

describe("estimateRecipePricePerServing – pris per spiselig kilo (#645)", () => {
  // Fasit regnet for hånd fra butikkprisen og Matvaretabellens spiselige andel.
  const melon = ing("melon", { edibleFraction: 0.46 });
  const observed = (price: Partial<EdiblePriceInput> & { nokPerKg: number }) => ({
    priceByIngredientId: new Map([["melon", { basis: "weight" as const, ...price }]]),
  });
  const runMelon = (
    price: Partial<EdiblePriceInput> & { nokPerKg: number },
    recipeLine: Record<string, unknown> = line("melon", "g", 200),
    ingredient = melon,
  ) => run([recipeLine], [ingredient], [melonPrice(price.nokPerKg)], 1, observed(price));
  const melonPrice = (nokPerKg: number) => price("melon", nokPerKg, "per_kg");

  it("hel vare: 200 g vannmelon til 24,90 kr/kg koster 10,83 kr, ikke 4,98", () => {
    // 0,2 × 24,90 / 0,46 = 10,826. Lav og høy fra hver sin vare: 0,2 × 34,90 / 0,46 = 15,174.
    const r = runMelon({
      nokPerKg: 24.9,
      nokPerKgLow: 24.9,
      nokPerKgHigh: 34.9,
      itemForm: "whole",
      lowItemForm: "whole",
      highItemForm: "whole",
    });
    expect(r.price?.nokPerServing).toBeCloseTo(10.826, 3);
    expect(r.lineItems[0]!.costPerServingLowNok).toBeCloseTo(10.826, 3);
    expect(r.lineItems[0]!.costPerServingHighNok).toBeCloseTo(15.174, 3);
    expect(r.uncorrectedPriceIngredientIds).toEqual([]);
  });

  it("lav og høy pris rettes hver for seg når bare den ene varen er hel", () => {
    // Lav er renset: 0,2 × 30 = 6. Høy er hel: 0,2 × 34,90 / 0,46 = 15,174.
    const r = runMelon({
      nokPerKg: 24.9,
      nokPerKgLow: 30,
      nokPerKgHigh: 34.9,
      itemForm: "whole",
      lowItemForm: "edible",
      highItemForm: "whole",
    });
    expect(r.lineItems[0]!.costPerServingLowNok).toBeCloseTo(6, 6);
    expect(r.lineItems[0]!.costPerServingHighNok).toBeCloseTo(15.174, 3);
  });

  it("gram, stykk og volum rettes likt", () => {
    // 200 g, 2 stk à 100 g og 2 dl med tetthet 1 er samme mengde: 10,826 kr.
    const whole = { nokPerKg: 24.9, itemForm: "whole" as const };
    const pieces = {
      ingredientId: "melon",
      displayQuantity: 2,
      displayUnit: "stk",
      optional: false,
    };
    const byPiece = Ingredient.parse({ ...melon, gramPerPiece: 100 });
    const byVolume = ing("melon", { edibleFraction: 0.46, density: 1 });
    expect(runMelon(whole, pieces, byPiece).price?.nokPerServing).toBeCloseTo(10.826, 3);
    expect(runMelon(whole, line("melon", "ml", 200), byVolume).price?.nokPerServing).toBeCloseTo(
      10.826,
      3,
    );
  });

  it("renset vare og stykkpris rettes ikke", () => {
    for (const price of [
      { nokPerKg: 24.9, itemForm: "edible" as const },
      { nokPerKg: 24.9, basis: "piece" as const, itemForm: "whole" as const },
    ]) {
      const r = runMelon(price);
      expect(r.price?.nokPerServing).toBeCloseTo(4.98, 6);
      expect(r.uncorrectedPriceIngredientIds).toEqual([]);
    }
  });

  it("vekt oppgitt med skall i oppskriften rettes ikke", () => {
    const r = runMelon(
      { nokPerKg: 24.9, itemForm: "whole" },
      { ...line("melon", "g", 200), note: "veid med skall" },
    );
    expect(r.price?.nokPerServing).toBeCloseTo(4.98, 6);
  });

  it("bakepoteter i antall: pris for hele poteten, og skrelt spises 82 %", () => {
    // Fasit for hånd: 2 × 369 = 738 g kjøpes, 738 × 27,45 / 1000 = 20,2581 kr. Skrelt: 738 × 0,82 = 605,16 g spises.
    const bakingPotato = Ingredient.parse({
      ...ing("melon", { edibleFraction: 0.82 }),
      gramPerPiece: 55,
      variantWeights: [
        { name: "bakepotet", words: ["bakepoteter"], gramPerPiece: 369, eatenWithPeel: true },
      ],
    });
    const cost = (amount: Record<string, unknown>) => {
      const potatoes = { ingredientId: "melon", optional: false, ...amount };
      const r = runMelon({ nokPerKg: 27.45, itemForm: "whole" }, potatoes, bakingPotato);
      return [r.totalResolvedMassGrams, r.price?.nokPerServing].map((n) => Number(n?.toFixed(4)));
    };
    // Som i oppskriftsfilene: bare antallet, uten ferdig vekt.
    const two = { displayQuantity: 2, displayUnit: "stk" };
    expect(cost({ ...two, note: "bakepoteter" })).toEqual([738, 20.2581]);
    expect(cost({ ...two, note: "bakepoteter, skrelte" })).toEqual([605.16, 20.2581]);
    expect(cost({ ...two, note: "bakepoteter, trenger ikke å skrelles" })).toEqual([738, 20.2581]);
    const weighed = { ...line("melon", "g", 738), note: "bakepoteter, uskrelte" };
    expect(cost(weighed)).toEqual([738, 20.2581]);
  });

  it("manglende merke eller andel gir urettet pris med forbehold", () => {
    const unmarked = runMelon({ nokPerKg: 24.9 });
    const noFraction = runMelon(
      { nokPerKg: 24.9, itemForm: "whole" },
      line("melon", "g", 200),
      ing("melon"),
    );
    const evidenceOnly = run([line("melon", "g", 200)], [melon], [melonPrice(24.9)], 1);
    for (const r of [unmarked, noFraction, evidenceOnly]) {
      expect(r.price?.nokPerServing).toBeCloseTo(4.98, 6);
      expect(r.uncorrectedPriceIngredientIds).toEqual(["melon"]);
      expect(r.caveats.join(" ")).toContain("ikke rettet for skall");
    }
    // Spises alt, er det ingenting å rette og ikke noe forbehold.
    const all = run(
      [line("melon", "g", 200)],
      [ing("melon", { edibleFraction: 1 })],
      [melonPrice(24.9)],
      1,
    );
    expect(all.uncorrectedPriceIngredientIds).toEqual([]);
  });
});

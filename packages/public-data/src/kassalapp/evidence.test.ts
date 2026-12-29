import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { estimateRecipePricePerServing } from "@etisk-mat/scoring";
import { productToPricePerKg } from "./price";
import { buildKassalappPriceEvidence, KASSALAPP_SOURCE_RECORD_ID } from "./evidence";
import { currentPriceNok, type KassalappProduct } from "./api";

const TS = "2026-06-14T00:00:00.000Z";

const FLOUR: KassalappProduct = {
  name: "Hvetemel 2 kg",
  ean: "7038010000001",
  url: "https://kassal.app/produkt/hvetemel",
  current_price: 50,
  weight: 2,
  weight_unit: "kg",
  store: { name: "Meny" },
};

describe("buildKassalappPriceEvidence", () => {
  it("bygger et gyldig price-bevis (nok, per_kg, ingrediens, Kassalapp-kilde)", () => {
    const price = productToPricePerKg({
      currentPrice: currentPriceNok(FLOUR),
      weight: FLOUR.weight,
      weightUnit: FLOUR.weight_unit,
    });
    expect(price.ok).toBe(true);
    if (!price.ok) return;
    const ev = buildKassalappPriceEvidence({
      ingredientId: "ing-test-mel",
      product: FLOUR,
      price,
      retrievedAt: TS,
    });

    expect(() => EvidenceItem.parse(ev)).not.toThrow();
    expect(ev.dimension).toBe("price");
    expect(ev.value).toBe(25); // 50 kr / 2 kg
    expect(ev.valueUnit).toBe("nok");
    expect(ev.valueBasis).toBe("per_kg");
    expect(ev.subjectType).toBe("ingredient");
    expect(ev.subjectId).toBe("ing-test-mel");
    expect(ev.source.sourceRecordId).toBe(KASSALAPP_SOURCE_RECORD_ID);
    expect(ev.source.retrievalMethod).toBe("api");
    expect(ev.confidence).toBeGreaterThan(0);
    expect(ev.confidence).toBeLessThan(1);
  });

  it("tom vare-URL (f.eks. fra REMA) gir Kassalapp som kildeadresse, ikke ugyldig bevis", () => {
    const product = { ...FLOUR, url: "" };
    const price = productToPricePerKg({
      currentPrice: currentPriceNok(product),
      weight: product.weight,
      weightUnit: product.weight_unit,
    });
    if (!price.ok) throw new Error("forventet pris");
    const ev = buildKassalappPriceEvidence({
      ingredientId: "ing-test-mel",
      product,
      price,
      retrievedAt: TS,
    });
    expect(ev.source.url).toBe("https://kassal.app");
  });
});

describe("ende-til-ende: Kassalapp-pris → prisbevis → estimateRecipePricePerServing", () => {
  it("regner ut kr per porsjon fra et Kassalapp-prisbevis (ingen skår)", () => {
    const price = productToPricePerKg({
      currentPrice: currentPriceNok(FLOUR),
      weight: FLOUR.weight,
      weightUnit: FLOUR.weight_unit,
    });
    expect(price.ok).toBe(true);
    if (!price.ok) return;
    const evidence = buildKassalappPriceEvidence({
      ingredientId: "ing-test-mel",
      product: FLOUR,
      price,
      retrievedAt: TS,
    });

    const ingredient = Ingredient.parse({
      id: "ing-test-mel",
      canonicalName: "Hvetemel",
      slug: "hvetemel",
      category: "annet",
      createdAt: TS,
      updatedAt: TS,
    });
    const recipe = Recipe.parse({
      id: "recipe-test-pris",
      title: "Testbakst",
      slug: "testbakst",
      servings: 2,
      ingredients: [
        {
          ingredientId: "ing-test-mel",
          displayQuantity: 400,
          displayUnit: "g",
          canonicalQuantity: 400,
          canonicalUnit: "g",
          optional: false,
        },
      ],
      steps: ["Bland og stek."],
      source: { id: "srcm-test", sourceType: "manual_entry", title: "Test", retrievedAt: TS },
      isExampleData: true,
      createdAt: TS,
      updatedAt: TS,
    });

    const result = estimateRecipePricePerServing({
      soldFractionByFoodId: new Map(),
      recipe,
      ingredientsById: new Map([["ing-test-mel", ingredient]]),
      evidenceByIngredientId: new Map([["ing-test-mel", [evidence]]]),
    });

    // 400 g × 25 kr/kg = 10 kr totalt; / 2 porsjoner = 5 kr per porsjon.
    expect(result.price?.nokPerServing).toBeCloseTo(5, 5);
    expect(result.complete).toBe(true);
  });
});

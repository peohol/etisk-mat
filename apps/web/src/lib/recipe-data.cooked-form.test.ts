import { describe, expect, it } from "vitest";
import type { Recipe, RecipeIngredient } from "@etisk-mat/domain";
import { matvaretabellenTestSnapshot, nutritionSnapshotData } from "@etisk-mat/matvaretabellen";
import { expandBorrowsFor } from "@/data/ingredient-data-borrow";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView } from "@/lib/recipe-data";
import { ingredientMeta, recipeContributions } from "@/lib/shopping-list/contributions";
import { practicalLinesOf, shownQuantities } from "@/lib/practical-quantities";
import { ingredientLine } from "@/lib/user-agent/present";

/** Mengder målt ferdig kokt, gjennom hele nettsiden (#932). Fasittallene er regnet for hånd. */
const base = loadFallbackRecipes().find((recipe) => recipe.slug === "speilegg")!;
// Regnet av tallene for vanlig tørr pasta (05.016).
const PASTA = "ing-mvt-lasagneplater";

const viewOf = (over: Partial<RecipeIngredient>) =>
  pipelineRecipeView({
    ...base,
    servings: 1,
    ingredients: [
      {
        ingredientId: PASTA,
        displayQuantity: 500,
        displayUnit: "ml",
        canonicalQuantity: 500,
        canonicalUnit: "ml",
        optional: false,
        ...over,
      },
    ],
  } satisfies Recipe);

describe("pasta målt ferdig kokt", () => {
  const view = viewOf({ condition: "kokt", sourceLines: ["5 dl kokt pasta"] });

  it("næring og klima regnes av den tørre vekten", () => {
    // 500 ml × 0,59 = 295 g kokt. 295 × 133 ÷ 347 = 113,1 g tørr.
    expect(view.ingredientContributions[0]?.grams).toBeCloseTo(113.07, 2);
    // Kaloriene er de samme som i 295 g kokt pasta: 295 × 1,33 = 392.
    expect(view.ingredientContributions[0]?.nutrients.kcal).toBeCloseTo(392.4, 1);
  });

  it("leseren ser at mengden er kokt, og hvor mye det er tørt", () => {
    const [line] = view.ingredients;
    expect(line?.lineName).toBe("lasagneplater (kokt)");
    expect(line?.dryGrams).toBeCloseTo(113.07, 2);
    // Bytter leseren til gram, er det vekten av den kokte pastaen.
    expect(line?.densityGramPerMl).toBe(0.59);
    expect(ingredientLine(view, shownQuantities(view, 1), 0)).toBe(
      "500 ml lasagneplater (kokt) (ca. 110 g tørr)",
    );
    // I handlelisten er det den tørre varen som kjøpes.
    expect(ingredientMeta([view]).get(PASTA)?.name).toBe("Lasagneplater");
  });

  it("kjøper tørr vare, og måler aldri den kokte mengden i pakninger", () => {
    const [line] = view.ingredients;
    const rule = {
      ...line!.quantityRule,
      packs: [{ unit: "pakke", netGrams: 100, basis: "judged" as const }],
    };
    const packed = { ...view, ingredients: [{ ...line!, quantityRule: rule }] };
    expect(practicalLinesOf(packed)[0]?.rule.packs).toBeUndefined();
    expect(shownQuantities(packed, 2).lines[0]?.options[0]).toMatchObject({ unit: "ml" });
    // To porsjoner er 2 × 113,07 = 226,1 g tørr, ikke 590 g kokt.
    const [bought] = recipeContributions(packed, 2, undefined);
    expect(bought?.grams).toBeCloseTo(226.1, 1);
    // 226,1 g er 2,261 pakninger à 100 g.
    expect(bought?.need?.shares[0]).toBeCloseTo(2.261, 3);
  });

  it("den samme mengden tørr pasta er uendret", () => {
    const dry = viewOf({ displayUnit: "g", canonicalUnit: "g" });
    expect(dry.ingredientContributions[0]?.grams).toBe(500);
    expect(dry.ingredients[0]?.lineName).toBe("lasagneplater");
    expect(dry.ingredients[0]?.dryGrams).toBeUndefined();
  });
});

describe("en ingrediens med tallene i en lagret rad, som risen", () => {
  it("får omregningen av raden", () => {
    const row = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === "05.016")!;
    const id = "00000000-0000-4000-8000-000000000932";
    const data = nutritionSnapshotData({
      id,
      ingredientId: "ing-kokt-ris",
      ingredientName: "Ris",
      foodId: "05.016",
      row,
      lookupKey: "mvt:05.016",
      rationale: "Test.",
    });
    const expansion = expandBorrowsFor([], [{ id, ingredientId: "ing-kokt-ris", ...data }]);
    const rice = { id: "ing-kokt-ris", canonicalName: "Ris" } as Parameters<
      typeof expansion.applyBorrowedDensity
    >[0];
    expect(expansion.applyBorrowedDensity(rice).cookedForm).toEqual(data.cookedForm);
    expect(data.cookedForm?.dryFraction).toBeCloseTo(0.3833, 4);
  });
});

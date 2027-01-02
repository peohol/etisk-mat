import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines } from "./mass";
import { recipeScoresV2 } from "./recipeScoresV2";
import { missingMassCaveats, unresolvedWeightLines } from "./unresolvedWeight";

const TS = "2026-12-26T00:00:00.000Z";

function ingredient(id: string, canonicalName: string, extra: Partial<Ingredient> = {}) {
  return Ingredient.parse({
    id,
    canonicalName,
    slug: id,
    category: "grønnsak",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });
}

function recipe(id: string, ingredients: unknown[]): Recipe {
  return Recipe.parse({
    id,
    title: id,
    slug: id,
    servings: 4,
    ingredients,
    steps: ["Bland."],
    source: { id: "s", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

const kcal = (ingredientId: string) =>
  EvidenceItem.parse({
    id: `ev-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: "kcal per 100 g",
    dimension: "health",
    value: 100,
    valueUnit: "kcal",
    valueBasis: "per_100g",
    source: { id: "s", sourceType: "database", title: "Kilde", retrievedAt: TS },
    confidence: 0.8,
    retrievedAt: TS,
  });

const grams = (ingredientId: string, quantity: number, extra: object = {}) => ({
  ingredientId,
  displayQuantity: quantity,
  displayUnit: "g",
  canonicalQuantity: quantity,
  canonicalUnit: "g",
  ...extra,
});
const ONE_PACK = {
  ingredientId: "spinat",
  displayQuantity: 1,
  displayUnit: "stk",
  countedUnit: "pakke",
};
const ONE_TEASPOON = {
  ingredientId: "vanilje",
  displayQuantity: 1,
  displayUnit: "ts",
  canonicalQuantity: 5,
  canonicalUnit: "ml",
};
const TO_TASTE = { ingredientId: "salt", unspecifiedQuantity: true, note: "etter smak" };
const BAY_LEAF = { ingredientId: "laurbaerblad", displayQuantity: 2, displayUnit: "stk" };

const ingredientsById = new Map(
  [
    ingredient("pasta", "Pasta"),
    ingredient("spinat", "Spinat"),
    ingredient("vanilje", "Vaniljeekstrakt"),
    ingredient("salt", "Salt"),
    ingredient("laurbaerblad", "Laurbærblad", { category: "krydder_urter" }),
    ingredient("saus", "Saus"),
  ].map((item) => [item.id, item]),
);

describe("unresolvedWeightLines (#582)", () => {
  it("finner linjene med mengde uten vekt, med posisjon og grunn, men ikke «etter smak»", () => {
    const lines = unresolvedWeightLines(
      recipe("r", [grams("pasta", 300), ONE_PACK, TO_TASTE, ONE_TEASPOON, BAY_LEAF]),
      { recipesById: new Map(), ingredientsById },
    );
    expect(lines.map((line) => [line.linePosition, line.reason, line.uncounted])).toEqual([
      [1, "missing_canonical_mass", undefined],
      [3, "missing_density", undefined],
      [4, "missing_canonical_mass", "whole_spice"],
    ]);
  });

  it("peker på foreldrelinjen når råvaren uten vekt ligger i en underoppskrift", () => {
    const sauce = recipe("saus-oppskrift", [grams("pasta", 100), ONE_PACK]);
    const lines = unresolvedWeightLines(
      recipe("r", [grams("pasta", 300), grams("saus", 50, { subRecipeId: sauce.id })]),
      { recipesById: new Map([[sauce.id, sauce]]), ingredientsById },
    );
    expect(lines.map((line) => [line.linePosition, line.ingredientId])).toEqual([[1, "spinat"]]);
  });

  it("ris med tofu: pepperkorn og kanelstang er hele krydder, malt pepper har vekt som før (#933)", () => {
    const spices = new Map(
      [
        ingredient("pepper", "Pepper", { category: "krydder_urter", densityGramPerMl: 0.6 }),
        ingredient("kanel", "Kanel", { category: "krydder_urter" }),
        ingredient("basilikum", "Basilikum", { category: "krydder_urter" }),
        ingredient("timian", "Timian", { category: "krydder_urter" }),
        ingredient("safran", "Safran", { category: "krydder_urter" }),
      ].map((item) => [item.id, item] as const),
    );
    const line = (ingredientId: string, countedUnit: string, source: string) => ({
      ingredientId,
      displayQuantity: 1,
      displayUnit: "stk",
      countedUnit,
      sourceLines: [source],
    });
    const lines = [
      line("pepper", "pepperkorn", "4 peppercorns"),
      line("kanel", "bit", "1-inch piece cinnamon stick"),
      line("basilikum", "blad", "8–12 fresh basil leaves"),
      line("timian", "kvist", "4 sprigs of fresh thyme"),
      line("safran", "tråd", "8 saffron threads"),
      { ...ONE_TEASPOON, ingredientId: "pepper", displayQuantity: 0.5, canonicalQuantity: 2.5 },
    ];
    const context = { recipesById: new Map(), ingredientsById: spices };
    expect(
      unresolvedWeightLines(recipe("r", lines), context).map(({ ingredientId, uncounted }) => [
        ingredientId,
        uncounted,
      ]),
    ).toEqual([
      ["pepper", "whole_spice"],
      ["kanel", "whole_spice"],
      ["basilikum", "herb_leaves"],
      ["timian", "herb_sprigs"],
      ["safran", "spice_threads"],
    ]);
    // Leseren får vite at urtene ikke er regnet med (#957).
    expect(missingMassCaveats(resolveRecipeMassLines(recipe("r", lines), spices), spices)).toEqual([
      "Hele krydder som tas ut før servering, er ikke med i skåren: Pepper, Kanel.",
      "Urter oppgitt i blader er ikke med i skåren: Basilikum.",
      "Krydder oppgitt i kvister eller tråder er ikke med i skåren: Timian, Safran.",
    ]);
    // ½ ts = 2,5 ml · 0,6 g/ml
    expect(resolveRecipeMassLines(recipe("r", lines), spices).totalResolvedMassGrams).toBeCloseTo(
      1.5,
    );
  });

  it("er tom når alle linjer har vekt", () => {
    expect(
      unresolvedWeightLines(recipe("r", [grams("pasta", 300)]), {
        recipesById: new Map(),
        ingredientsById,
      }),
    ).toEqual([]);
  });
});

describe("missingMassCaveats (#582)", () => {
  it("sier hvilke ingredienser som ikke er med, og skiller grunnene", () => {
    const lines = [grams("pasta", 300), ONE_PACK, TO_TASTE, ONE_TEASPOON, BAY_LEAF];
    expect(
      missingMassCaveats(
        resolveRecipeMassLines(recipe("r", [...lines, grams("ukjent", 5)]), ingredientsById),
        ingredientsById,
      ),
    ).toEqual([
      "Ikke med i skåren fordi vekten mangler: Spinat, Vaniljeekstrakt.",
      "Ikke med i skåren fordi ingrediensen er ukjent: ukjent.",
      "Uten mengde i oppskriften, og derfor ikke med i skåren: Salt.",
      "Hele krydder som tas ut før servering, er ikke med i skåren: Laurbærblad.",
    ]);
  });

  it("dyrevelferden skiller manglende vekt fra manglende kaloridata", () => {
    const welfareOf = (lines: unknown[], withKcal: string[]) =>
      recipeScoresV2(
        {
          recipe: recipe("r", lines),
          ingredientsById: new Map([
            ...ingredientsById,
            ["torsk", ingredient("torsk", "Torsk", { category: "fisk_skalldyr" })],
          ]),
          evidenceByIngredientId: new Map(withKcal.map((id) => [id, [kcal(id)]])),
        },
        { computedAt: TS },
      ).welfare;

    const scored = welfareOf(
      [grams("pasta", 300), grams("torsk", 100), ONE_PACK],
      ["pasta", "torsk"],
    );
    if (!scored.assessed) throw new Error("Forventet en vurdert dyrevelferd.");
    const caveats = scored.score.explanation.caveats.join(" ");
    expect(caveats).toContain("vekten mangler: Spinat");
    expect(caveats).not.toContain("mangler kaloridata");

    const reasonOf = (lines: unknown[], withKcal: string[]) => {
      const result = welfareOf(lines, withKcal);
      return result.assessed || !("reason" in result) ? "" : result.reason;
    };
    const pieceOfCod = { ingredientId: "torsk", displayQuantity: 1, displayUnit: "stk" };
    expect(reasonOf([grams("pasta", 300), pieceOfCod], ["pasta", "torsk"])).toContain(
      "vekten mangler for Torsk",
    );
    expect(reasonOf([grams("pasta", 300), grams("torsk", 100)], ["pasta"])).toContain(
      "kaloridata mangler for Torsk",
    );
  });
});

import { describe, expect, it } from "vitest";
import { Ingredient, Recipe } from "@etisk-mat/domain";
import { ingredientIdsWithSubRecipes, weightFactsUsed } from "./subRecipeFlatten";
import { checkSubRecipeLink } from "./subRecipeLink";
import { unresolvedWeightLines } from "./unresolvedWeight";

const TS = "2026-12-26T00:00:00.000Z";

const ingredient = (id: string, extra: Partial<Ingredient> = {}) =>
  Ingredient.parse({
    id,
    canonicalName: id,
    slug: id.replaceAll("ø", "o"),
    category: "grønnsak",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });

const recipe = (id: string, ingredients: unknown[], status = "published") =>
  Recipe.parse({
    id,
    title: id,
    slug: id,
    servings: 4,
    status,
    ingredients,
    steps: ["Bland."],
    source: { id: "s", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });

const line = (ingredientId: string, quantity: number, unit: "g" | "ml", extra: object = {}) => ({
  ingredientId,
  displayQuantity: quantity,
  displayUnit: unit,
  canonicalQuantity: quantity,
  canonicalUnit: unit,
  ...extra,
});
const SALT_TO_TASTE = { ingredientId: "salt", unspecifiedQuantity: true, note: "etter smak" };

const ingredientsById = new Map(
  [
    ingredient("avokado"),
    ingredient("tomat", { densityGramPerMl: 0.5 }),
    ingredient("løk", { densityGramPerMl: 0.6 }),
    ingredient("hvitløk"),
    ingredient("koriander"),
    ingredient("salt"),
    ingredient("salsa"),
  ].map((item) => [item.id, item]),
);

/** 400 ml tomat × 0,5 = 200 g, 100 ml løk × 0,6 = 60 g og 5 g hvitløk: 265 g, der 260 g er 500 ml. */
const SALSA = recipe("salsa-oppskrift", [
  line("tomat", 400, "ml"),
  line("løk", 100, "ml"),
  line("hvitløk", 5, "g"),
  SALT_TO_TASTE,
]);
const context = (...recipes: Recipe[]) => ({
  recipesById: new Map(recipes.map((item) => [item.id, item])),
  ingredientsById,
});
const dip = (salsaLine: object) =>
  recipe("dipp", [line("avokado", 300, "g"), salsaLine], "needs_review");
const TWO_TABLESPOONS = line("salsa", 30, "ml");

describe("kobling til en underoppskrift (#758)", () => {
  it("regner ut vekten av volumet fra underoppskriften, og fordeler den på råvarene", () => {
    const link = checkSubRecipeLink(dip(TWO_TABLESPOONS), 1, SALSA.id, context(SALSA));
    if (!link.ok) throw new Error(link.reason);
    // 260 g / 500 ml = 0,52 g/ml, så 30 ml = 15,6 g.
    expect(link.grams).toBeCloseTo(15.6, 6);
    // Andelen av hele salsaen: 15,6 / 265.
    expect(link.components.map((item) => item.ingredientId)).toEqual(["tomat", "løk", "hvitløk"]);
    expect(link.components[0]!.grams).toBeCloseTo((200 * 15.6) / 265, 6);
    expect(link.components.reduce((sum, item) => sum + item.grams, 0)).toBeCloseTo(15.6, 6);
  });

  it("en vekt på linjen selv går foran den utregnede", () => {
    expect(
      checkSubRecipeLink(dip(line("salsa", 53, "g")), 1, SALSA.id, context(SALSA)),
    ).toMatchObject({ ok: true, grams: 53 });
  });

  it("gir «mangler», ikke et tall, når en råvare i underoppskriften ikke har vekt (#748)", () => {
    const salsa = recipe("salsa-oppskrift", [...SALSA.ingredients, line("koriander", 30, "ml")]);
    expect(checkSubRecipeLink(dip(TWO_TABLESPOONS), 1, salsa.id, context(salsa))).toMatchObject({
      ok: false,
      reason: "missing_within",
      missing: [{ ingredientId: "koriander", subRecipeId: salsa.id }],
    });
    // Er linjen alt koblet, peker saken på råvaren i underoppskriften, ikke på linjens egen ingrediens.
    expect(
      unresolvedWeightLines(dip({ ...TWO_TABLESPOONS, subRecipeId: salsa.id }), context(salsa)).map(
        ({ linePosition, ingredientId, subRecipeId }) => [linePosition, ingredientId, subRecipeId],
      ),
    ).toEqual([[1, "koriander", salsa.id]]);
  });

  it("gir ingen vekt når linjen er telt, eller når lite av underoppskriften er oppgitt i volum", () => {
    const portion = { ingredientId: "salsa", displayQuantity: 1, displayUnit: "stk" };
    expect(checkSubRecipeLink(dip(portion), 1, SALSA.id, context(SALSA))).toEqual({
      ok: false,
      reason: "no_weight",
    });
    // 60 g av 260 g er oppgitt i volum.
    const weighed = recipe("veid", [line("tomat", 200, "g"), line("løk", 100, "ml")]);
    expect(checkSubRecipeLink(dip(TWO_TABLESPOONS), 1, weighed.id, context(weighed))).toEqual({
      ok: false,
      reason: "no_weight",
    });
  });

  it("avviser en oppskrift som ikke finnes, ikke er publisert eller viser tilbake til retten", () => {
    const main = dip(TWO_TABLESPOONS);
    const reason = (id: string, ...recipes: Recipe[]) =>
      checkSubRecipeLink(main, 1, id, context(...recipes));
    expect(reason("finnes-ikke", SALSA)).toEqual({ ok: false, reason: "not_found" });
    const draft = recipe("utkast", [line("tomat", 100, "ml")], "needs_review");
    expect(reason(draft.id, draft)).toEqual({ ok: false, reason: "draft" });
    const back = recipe("tilbake", [line("avokado", 10, "g", { subRecipeId: "dipp" })]);
    const via = recipe("via", [line("salsa", 10, "g", { subRecipeId: back.id })]);
    expect(reason(via.id, via, back)).toEqual({ ok: false, reason: "circular" });
    const itself = recipe("dipp", [line("tomat", 100, "ml")]);
    expect(reason(itself.id, itself)).toEqual({ ok: false, reason: "circular" });
  });

  it("skårene bygger på råvarene i underoppskriften, ikke på plassholderen", () => {
    const linked = dip({ ...TWO_TABLESPOONS, subRecipeId: SALSA.id });
    expect(ingredientIdsWithSubRecipes(linked, context(SALSA).recipesById)).toEqual([
      "avokado",
      "tomat",
      "løk",
      "hvitløk",
      "salt",
    ]);
    // Kan underoppskriften ikke leses, gjelder linjens egen ingrediens.
    expect(ingredientIdsWithSubRecipes(linked, new Map())).toEqual(["avokado", "salsa"]);
  });
});

describe("weightFactsUsed: hvilke vekter om ingrediensene oppskriften bygger på (#723)", () => {
  it("tar med volum og hele stykker, også i underoppskriften, men ikke linjer som har vekten selv", () => {
    const facts = new Map([
      ...ingredientsById,
      ["lime", ingredient("lime", { gramPerPiece: 33, densityGramPerMl: 1 })] as const,
    ]);
    const lime = { ingredientId: "lime", displayQuantity: 0.5, displayUnit: "stk" };
    const main = recipe("dipp", [
      line("løk", 20, "g"),
      lime,
      { ...TWO_TABLESPOONS, subRecipeId: SALSA.id },
    ]);
    expect(
      weightFactsUsed(main, { recipesById: context(SALSA).recipesById, ingredientsById: facts }),
    ).toEqual([
      { ingredientId: "lime", fact: "gramPerPiece" },
      { ingredientId: "tomat", fact: "densityGramPerMl" },
      { ingredientId: "løk", fact: "densityGramPerMl" },
    ]);
    // Antallet er alt regnet om til gram med standardvekten; en annen vekt på linjen er kildens egen.
    const grams = (canonicalQuantity: number) =>
      weightFactsUsed(recipe("a", [{ ...lime, canonicalQuantity, canonicalUnit: "g" }]), {
        recipesById: new Map(),
        ingredientsById: facts,
      }).length;
    expect([grams(16.5), grams(20)]).toEqual([1, 0]);
    // Skiver bygger på skivevekten, som også kan være lånt (#922). Andre deler vises ikke med egen kilde.
    const bread = new Map([
      [
        "brød",
        ingredient("brød", { gramPerCountedUnit: { skive: 40, båt: 10 }, gramPerPiece: 500 }),
      ],
    ]);
    const counted = (countedUnit: string) =>
      weightFactsUsed(
        recipe("b", [
          { ingredientId: "brød", displayQuantity: 2, displayUnit: "stk", countedUnit },
        ]),
        { recipesById: new Map(), ingredientsById: bread },
      ).map(({ fact }) => fact);
    expect(counted("skive")).toEqual(["gramPerCountedUnit.skive"]);
    expect(counted("båt")).toEqual([]);
  });
});

it("viser kontrolløren det som spises av råvarene, ikke vekten med bein (#868)", () => {
  const parts = line("avokado", 1350, "g", { edibleWeight: { fraction: 0.74, foodId: "03.332" } });
  const sub = recipe("gryte-oppskrift", [parts]);
  const link = checkSubRecipeLink(dip(line("salsa", 499.5, "g")), 1, sub.id, context(sub));
  if (!link.ok) throw new Error(link.reason);
  // Hele gryten er 1350 × 0,74 = 999 g, så 499,5 g er halvparten.
  expect(link.components).toHaveLength(1);
  expect(link.components[0]!.grams).toBeCloseTo(499.5, 6);
});

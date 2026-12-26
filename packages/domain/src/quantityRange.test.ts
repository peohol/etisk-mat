import { describe, expect, it } from "vitest";
import {
  crossCheckIngredientQuantities,
  quantitiesNotHighestInRange,
  quantityFoundInText,
  withSourceRange,
} from "./quantityCrossCheck";
import { containsQuantityRange, sourceQuantityRange } from "./quantityRange";
import { RecipeIngredient } from "./recipe";
import { detectRecipeShapeReviewIssues } from "./reviewIssueDetection";

describe("sourceQuantityRange (#616)", () => {
  // Ordrett fra kildene til de lagrede oppskriftene, og verdiene er lest av for hånd.
  it.each([
    ["1–2 tablespoons olive oil", 1, 2],
    ["2–3 ripe tomatoes (optionally peeled)", 2, 3],
    ["2–3 tbsp milk (optional)", 2, 3],
    ["3–6 fresh serrano chili peppers (start with 3)", 3, 6],
    ["1 can (14–16 oz) of peeled, diced tomatoes", 14, 16],
    // To mål for samme intervall: det metriske brukes.
    ["¼–½ cup (about 50–100 ml) cider vinegar (optional)", 50, 100],
    ["2–3 skiver brød", 2, 3],
    ["1 1/2–2 dl melk", 1.5, 2],
    ["½–1 chili", 0.5, 1],
    ["1 cup to 2 cups flour", 1, 2],
    ["1 onion or 2 onions, chopped", 1, 2],
    ["1 tomat eller 2 tomater", 1, 2],
    ["2 cm fersk ingefær (10–15 g)", 10, 15],
    ["1 boks tomater, 400–500 g", 400, 500],
  ])("«%s» er %s til %s", (line, low, high) => {
    expect(sourceQuantityRange(line)).toMatchObject({ low, high });
  });

  it.each([
    // Eksakt mengde går foran.
    "2 oz (50 g) 2–3 day-old white bread (optional—leave out for a thinner soup)",
    "Bananas (the riper the better), mashed, 3 ea. (243–456 g)",
    "2–3 tomater (ca. 400 g)",
    // To mål for samme mengde.
    "120 g (½ cup or 4 oz) wheat flour",
    "4 tablespoons mayonnaise or 2 dL olive oil",
    // Alder, tid, temperatur og mål på biter.
    "Brød, 2–3 dager gammelt",
    "Vann, kokt i 5–10 minutter",
    "2–3 inch piece of ginger",
    "Bread, sliced ½–1 inch thick",
    // Andel av en annen linje (ADR 0184 pkt. 9) og størrelser uten mål.
    "½–¾ av tomatens vekt",
    "2–3 pinches salt",
    // To ulike varer, der den ene begynner med samme ord.
    "1 egg or 2 egg whites",
    "1 egg eller 2 eggehviter",
    "1 lemon or 2 lemon halves",
    // Ikke et intervall.
    "2 ss",
    "1,5 dl",
    "1 stk - hakket",
    "opptil 3 ss",
    "3–2 egg",
    "etter smak",
  ])("«%s» er ikke et mengdeintervall", (line) => {
    expect(containsQuantityRange(line)).toBe(false);
  });

  it("en eksakt mengde ved siden av et intervall kan fortsatt settes", () => {
    const found = (text: string, displayQuantity: number, displayUnit: string) =>
      quantityFoundInText([text], { displayQuantity, displayUnit });
    expect(found("2 oz (50 g) 2–3 day-old white bread", 50, "g")).toBe(true);
    expect(found("Bananas, mashed, 3 ea. (243–456 g)", 3, "stk")).toBe(true);
    expect(found("Bananas, mashed, 3 ea. (243–456 g)", 456, "g")).toBe(false);
    // Bare det metriske intervallet gjelder: ½ cup (118 ml) godtas ikke når kilden sier 100 ml.
    expect(found("¼–½ cup (about 50–100 ml) cider vinegar", 100, "ml")).toBe(true);
    expect(found("¼–½ cup (about 50–100 ml) cider vinegar", 118, "ml")).toBe(false);
  });
});

/** ml og gram er regnet for hånd: 1 ss = 15 ml, 1 oz = 28,35 g. */
const line = (
  sourceLine: string,
  displayQuantity: number,
  displayUnit: "g" | "ml" | "ss" | "stk",
  extra: Partial<RecipeIngredient> = {},
): RecipeIngredient =>
  RecipeIngredient.parse({
    ingredientId: "ing-x",
    displayQuantity,
    displayUnit,
    ...(displayUnit === "stk"
      ? {}
      : {
          canonicalQuantity: displayUnit === "ss" ? displayQuantity * 15 : displayQuantity,
          canonicalUnit: displayUnit === "g" ? "g" : "ml",
        }),
    sourceLines: [sourceLine],
    ...extra,
  });

describe("høyeste verdi på oppskriftslinjen (#616)", () => {
  it.each([
    [line("1–2 tablespoons olive oil", 2, "ss"), 1],
    [line("2–3 tbsp milk (optional)", 3, "ss", { optional: true }), 2],
    [line("2–3 tbsp milk (optional)", 45, "ml"), 30],
    [line("2–3 ripe tomatoes (optionally peeled)", 3, "stk"), 2],
    [line("3–6 fresh serrano chili peppers (start with 3)", 6, "stk"), 3],
    // 16 oz = 454 g, og 14/16 av det er 397 g. Nedre verdi er avrundet for visning.
    [line("1 can (14–16 oz) of peeled, diced tomatoes", 454, "g"), 397],
    // 1 cup = 236,6 ml, så 2–3 cups er 473–710 ml.
    [line("2–3 cups water", 710, "ml"), 473],
    [line("¼–½ cup (about 50–100 ml) cider vinegar (optional)", 100, "ml"), 50],
    [line("2–3 slices bread", 3, "stk", { countedUnit: "skive" }), 2],
  ])("%j følger regelen, og koden legger til nedre verdi", (correct, minimum) => {
    expect(quantitiesNotHighestInRange([correct]).size).toBe(0);
    expect(withSourceRange(correct)).toEqual({ ...correct, displayQuantityMin: minimum });
    expect(() => RecipeIngredient.parse(withSourceRange(correct))).not.toThrow();
  });

  it.each([
    [line("2–3 tbsp milk (optional)", 2, "ss"), "3 ss"],
    [line("2–3 tbsp milk (optional)", 2.5, "ss"), "3 ss"],
    [line("3–6 fresh serrano chili peppers (start with 3)", 3, "stk"), "6 stk"],
    [line("1 can (14–16 oz) of peeled, diced tomatoes", 400, "g"), "454 g"],
    [line("1 can (14–16 oz) of peeled, diced tomatoes", 1, "stk"), "454 g"],
    [line("¼–½ cup (about 50–100 ml) cider vinegar (optional)", 75, "ml"), "100 ml"],
  ])("%j har feil mengde, og forklaringen oppgir riktig verdi", (wrong, expected) => {
    const found = quantitiesNotHighestInRange([wrong]).get(0);
    expect(found?.explanation).toContain(`høyeste verdi: ${expected}.`);
    expect(withSourceRange(wrong).displayQuantityMin).toBeUndefined();
    // Samme funn holder oppskriften tilbake i vurderingen.
    expect(detectRecipeShapeReviewIssues("c-1", [wrong], "2026-12-26T00:00:00.000Z")).toMatchObject(
      [{ kind: "ill_defined_quantity", severity: "blocker" }],
    );
  });

  it("rører ikke linjer uten intervall, uten mengde eller med flere kildelinjer", () => {
    const plain = line("2 tbsp oil", 2, "ss");
    const sum = line("1–2 tbsp oil", 3, "ss", { sourceLines: ["1–2 tbsp oil", "1 tbsp oil"] });
    const none = RecipeIngredient.parse({ ingredientId: "ing-x", unspecifiedQuantity: true });
    expect(quantitiesNotHighestInRange([plain, sum, none]).size).toBe(0);
    for (const item of [plain, sum, none]) expect(withSourceRange(item)).toEqual(item);
  });

  it("fjerner en nedre verdi som ikke følger av kildelinjen", () => {
    const invented = line("2 tbsp oil", 2, "ss", { displayQuantityMin: 1 });
    expect(withSourceRange(invented).displayQuantityMin).toBeUndefined();
  });

  it("deler to linjer en kildelinje, holder det at én følger regelen", () => {
    const source = "2–3 slices of bread, buttered";
    const bread = line(source, 3, "stk", { countedUnit: "skive" });
    expect(quantitiesNotHighestInRange([bread, line(source, 10, "g")]).size).toBe(0);
  });

  it("kryssjekken krever høyeste verdi i masse og volum", () => {
    const source = ["2–3 dl fløte"];
    expect(crossCheckIngredientQuantities(source, [line(source[0]!, 300, "ml")])).toEqual([]);
    expect(crossCheckIngredientQuantities(source, [line(source[0]!, 200, "ml")])).toEqual([
      { line: "2–3 dl fløte", sourceQuantity: 300, unit: "ml" },
    ]);
  });

  it("skjemaet avviser nedre verdi som ikke er lavere, og nedre verdi uten mengde", () => {
    const base = line("2–3 tbsp milk", 3, "ss");
    expect(RecipeIngredient.safeParse({ ...base, displayQuantityMin: 3 }).success).toBe(false);
    expect(RecipeIngredient.safeParse({ ...base, displayQuantityMin: 0 }).success).toBe(false);
    expect(
      RecipeIngredient.safeParse({
        ingredientId: "ing-x",
        unspecifiedQuantity: true,
        displayQuantityMin: 1,
      }).success,
    ).toBe(false);
  });
});

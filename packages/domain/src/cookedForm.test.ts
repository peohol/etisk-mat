import { describe, expect, it } from "vitest";
import { cookedFormOfLine, lineFoodName, lineIsMeasuredCooked } from "./cookedForm";
import { standardPortionNote } from "./cookingFat";
import { RecipeIngredient } from "./recipe";

const line = (over: Partial<RecipeIngredient> = {}) =>
  RecipeIngredient.parse({
    ingredientId: "ing-ris",
    displayQuantity: 474,
    displayUnit: "ml",
    canonicalQuantity: 474,
    canonicalUnit: "ml",
    condition: "kokt",
    ...over,
  });

describe("mengder målt ferdig kokt (#932)", () => {
  it.each([
    "2 cups cooked rice",
    "½ cup (120 g) cooked white rice",
    "1,5 dl kokt ris",
    "Cooked rice (leftover rice works well)",
    "3 cups precooked long-grain rice",
    "400 g ferdigkokt ris",
  ])("«%s» er målt kokt", (source) => {
    expect(lineIsMeasuredCooked(line({ sourceLines: [source] }))).toBe(true);
  });

  it.each([
    "1 cup rice, cooked",
    "200 g rice cooked in stock",
    "1 cup uncooked rice",
    "2 dl ukokt ris",
    "200 g pasta, kokt etter anvisning",
    "1 cup rice",
  ])("«%s» er målt tørr", (source) => {
    expect(lineIsMeasuredCooked(line({ sourceLines: [source] }))).toBe(false);
  });

  it("krever at tilstanden på linjen er kokt, og at linjen har en mengde", () => {
    const sourceLines = ["2 cups cooked rice"];
    expect(lineIsMeasuredCooked(line())).toBe(true);
    expect(lineIsMeasuredCooked(line({ sourceLines, condition: "tørr" }))).toBe(false);
    expect(lineIsMeasuredCooked(line({ sourceLines, condition: undefined }))).toBe(false);
    const without = RecipeIngredient.parse({
      ingredientId: "ing-ris",
      unspecifiedQuantity: true,
      condition: "kokt",
      sourceLines,
    });
    expect(lineIsMeasuredCooked(without)).toBe(false);
  });

  it("en standardporsjon er veid tørr, også når kilden skriver «cooked rice»", () => {
    const note = standardPortionNote("til servering", "Ris, polert, langkornet, tørr");
    const portion = line({ note, sourceLines: ["cooked rice, to serve"] });
    expect(lineIsMeasuredCooked(portion)).toBe(false);
  });

  it("gir ingen omregning for en vare uten tall for den kokte varen", () => {
    const cookedForm = { dryFraction: 0.32, densityGramPerMl: 0.73 };
    expect(cookedFormOfLine(line(), { cookedForm })).toBe(cookedForm);
    expect(cookedFormOfLine(line({ condition: "tørr" }), { cookedForm })).toBeUndefined();
    expect(cookedFormOfLine(line(), {})).toBeUndefined();
  });

  it("leseren ser at mengden er kokt, men bare én gang", () => {
    expect(lineFoodName(line(), "Ris")).toBe("Ris (kokt)");
    expect(lineFoodName(line({ condition: "tørr" }), "Ris")).toBe("Ris");
    expect(lineFoodName(line(), "Kokt ris")).toBe("Kokt ris");
    expect(lineFoodName(line({ note: "helst kokt dagen før" }), "Ris")).toBe("Ris");
  });
});

import { describe, expect, it } from "vitest";
import { lineGrams, standardServingPortion } from "./standardPortion";
import { relativeQuantityFactor } from "./quantityCrossCheck";

describe("standardporsjon for tilbehør til servering", () => {
  it("én skive loff per person fra Matvaretabellens porsjonsmål", () => {
    expect(standardServingPortion({ gramPerCountedUnit: { skive: 40 } }, 4)).toEqual({
      grams: 160,
      gramPerServing: 40,
      unitLabel: "skive",
    });
  });

  it("ett pitabrød per person når bare stykkvekt finnes", () => {
    expect(standardServingPortion({ gramPerPiece: 75 }, 2)).toEqual({
      grams: 150,
      gramPerServing: 75,
      unitLabel: "stk",
    });
  });

  it("en telt del går foran et helt stykke", () => {
    expect(
      standardServingPortion({ gramPerPiece: 500, gramPerCountedUnit: { skive: 40 } }, 1)
        ?.unitLabel,
    ).toBe("skive");
  });

  it("gir null når vekten mangler eller er tvetydig", () => {
    expect(standardServingPortion(null, 4)).toBeNull();
    expect(standardServingPortion({}, 4)).toBeNull();
    expect(standardServingPortion({ gramPerCountedUnit: { skive: 40, båt: 30 } }, 4)).toBeNull();
    expect(standardServingPortion({ gramPerPiece: 75 }, 0)).toBeNull();
  });
});

describe("relative mengder (ADR 0184 pkt. 9)", () => {
  it("leser faktoren foran «av» i teksten", () => {
    expect(relativeQuantityFactor("ca. ¾ av tomatens vekt")).toBe(0.75);
    expect(relativeQuantityFactor("1/2 av melet")).toBe(0.5);
    expect(relativeQuantityFactor("0,5 av vekten")).toBe(0.5);
  });

  it("gir null uten faktor, med flere ulike faktorer eller med intervall", () => {
    expect(relativeQuantityFactor("i skiver")).toBeNull();
    expect(relativeQuantityFactor("½ av tomaten eller ¾ av agurken")).toBeNull();
    expect(relativeQuantityFactor("½–¾ av tomatens vekt")).toBeNull();
    expect(relativeQuantityFactor("2 ss")).toBeNull();
  });

  it("regner linjens vekt fra kildebelagte vekter", () => {
    const tomato = { gramPerPiece: 95, gramPerCountedUnit: { skive: 13 } };
    const line = { displayQuantity: 1, displayUnit: "stk", countedUnit: null };
    expect(lineGrams(line, tomato)).toBe(95);
    expect(lineGrams({ ...line, displayQuantity: 3, countedUnit: "skive" }, tomato)).toBe(39);
    expect(lineGrams({ ...line, displayQuantity: 200, displayUnit: "g" }, null)).toBe(200);
    expect(lineGrams({ ...line, displayUnit: "ss" }, { densityGramPerMl: 0.9 })).toBeCloseTo(13.5);
    expect(lineGrams({ ...line, displayUnit: "ss" }, {})).toBeNull();
    expect(lineGrams({ ...line, displayQuantity: null }, tomato)).toBeNull();
  });
});

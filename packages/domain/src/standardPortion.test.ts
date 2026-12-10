import { describe, expect, it } from "vitest";
import { standardServingPortion } from "./standardPortion";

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

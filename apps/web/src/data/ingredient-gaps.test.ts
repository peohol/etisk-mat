import { describe, expect, it } from "vitest";
import { missingGapDimensions } from "./ingredient-gaps-core";

describe("missingGapDimensions", () => {
  it("returnerer ingenting når alt er dekket", () => {
    expect(
      missingGapDimensions({
        hasNutrition: true,
        hasEnvironment: true,
        welfareApplicable: true,
        hasWelfare: true,
        hasPrice: true,
      }),
    ).toEqual([]);
  });

  it("lister manglende dimensjoner i fast rekkefølge", () => {
    expect(
      missingGapDimensions({
        hasNutrition: false,
        hasEnvironment: false,
        welfareApplicable: true,
        hasWelfare: false,
        hasPrice: false,
      }),
    ).toEqual(["nutrition", "environment", "welfare", "price"]);
  });

  it("teller ikke velferd som hull når den ikke er relevant (plante)", () => {
    expect(
      missingGapDimensions({
        hasNutrition: true,
        hasEnvironment: true,
        welfareApplicable: false,
        hasWelfare: false,
        hasPrice: true,
      }),
    ).toEqual([]);
  });

  it("teller velferd som hull når den er relevant men mangler (animalsk)", () => {
    expect(
      missingGapDimensions({
        hasNutrition: true,
        hasEnvironment: true,
        welfareApplicable: true,
        hasWelfare: false,
        hasPrice: true,
      }),
    ).toEqual(["welfare"]);
  });
});

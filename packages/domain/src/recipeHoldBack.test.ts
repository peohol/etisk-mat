import { describe, expect, it } from "vitest";
import { isRecipeHeldBack, isSubstantialLine, type LineReadiness } from "./recipeHoldBack";

const line = (extra: Partial<LineReadiness> = {}): LineReadiness => ({
  massResolvable: true,
  hasNutrition: true,
  hasEnvironment: true,
  nutritionNotNeeded: false,
  ...extra,
});

describe("isRecipeHeldBack (ADR 0093/0098)", () => {
  it("slipper gjennom en oppskrift der alle linjer har næring", () => {
    expect(isRecipeHeldBack([line(), line({ hasEnvironment: false })])).toBe(false);
  });

  it("holder tilbake når én linje mangler næring", () => {
    expect(isRecipeHeldBack([line(), line({ hasNutrition: false })])).toBe(true);
  });

  it("holder ikke tilbake for næring som er godkjent som «ikke aktuelt»", () => {
    expect(
      isRecipeHeldBack([line(), line({ hasNutrition: false, nutritionNotNeeded: true })]),
    ).toBe(false);
  });

  it("en avklaring alene gir ingen skår", () => {
    expect(
      isRecipeHeldBack([
        line({ hasNutrition: false, hasEnvironment: false, nutritionNotNeeded: true }),
      ]),
    ).toBe(true);
  });

  it("holder tilbake uten masse og uten linjer", () => {
    expect(isRecipeHeldBack([line({ massResolvable: false })])).toBe(true);
    expect(isRecipeHeldBack([])).toBe(true);
  });

  it("uspesifisert mengde og garnityr teller ikke", () => {
    expect(isSubstantialLine({ unspecifiedQuantity: true })).toBe(false);
    expect(isSubstantialLine({ isGarnish: true })).toBe(false);
    expect(isSubstantialLine({})).toBe(true);
  });
});

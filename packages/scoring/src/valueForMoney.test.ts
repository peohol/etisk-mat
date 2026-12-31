import { describe, expect, it } from "vitest";
import { VALUE_FOR_MONEY_PARAMETERS, priceScore, valueForMoney } from "./index";

// Tallene er regnet for hånd fra formelen i docs/scoring/value-for-money-1.0.0.md, med egne parametere der verdien
// ellers ville fulgt kalibreringen.
const parameters = { ethicsWeight: 0.75, midpointNok: 30, steepness: 2 };
const PRICES = [0.5, 1, 3, 5, 10, 20, 40, 80, 200, 1000];
const { midpointNok } = VALUE_FOR_MONEY_PARAMETERS;

describe("priceScore", () => {
  it("følger formelen", () => {
    // 10 kr: 100 / (1 + 1/9) = 90. 60 kr: 100 / (1 + 4) = 20.
    expect(priceScore(10, parameters)).toBeCloseTo(90, 10);
    expect(priceScore(60, parameters)).toBeCloseTo(20, 10);
  });

  it("er nøyaktig 50 ved midtpunktet, også med de valgte parameterne", () => {
    expect(priceScore(30, parameters)).toBe(50);
    expect(priceScore(midpointNok)).toBe(50);
  });

  it("ligger mellom 0 og 100 og faller når prisen stiger", () => {
    const scores = PRICES.map((nok) => priceScore(nok)!);
    for (const score of scores) {
      expect(score).toBeGreaterThan(0);
      expect(score).toBeLessThan(100);
    }
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(new Set(scores).size).toBe(PRICES.length);
  });

  it("gir lite for å halvere en pris som alt er lav", () => {
    const gain = (nok: number) => priceScore(nok / 2)! - priceScore(nok)!;
    expect(gain(midpointNok / 5)).toBeLessThan(5);
    expect(gain(midpointNok / 5)).toBeLessThan(gain(midpointNok) / 5);
  });

  it("har ingen verdi uten en gyldig pris; ukjent er ikke gratis", () => {
    for (const nok of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, 0, -5])
      expect(priceScore(nok)).toBeUndefined();
  });
});

describe("valueForMoney", () => {
  it("er det vektede geometriske middelet", () => {
    // 81^0,75 = 27 og 90^0,25 = 3,080070, ganget sammen 83,1619.
    expect(valueForMoney({ ethics: 81, nokPerServing: 10 }, parameters)).toBeCloseTo(83.1619, 3);
    // Lik vekt: roten av 80 × 20 = 40.
    expect(
      valueForMoney({ ethics: 80, nokPerServing: 60 }, { ...parameters, ethicsWeight: 0.5 }),
    ).toBeCloseTo(40, 10);
  });

  it("holder seg i [0, 100], stiger med etikken og faller med prisen", () => {
    const ethics = [0, 0.5, 25, 50, 69.9, 70, 100];
    for (const nokPerServing of PRICES) {
      const values = ethics.map((score) => valueForMoney({ ethics: score, nokPerServing })!);
      expect(values[0]).toBe(0);
      expect(values.at(-1)).toBeLessThan(100);
      for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1]!);
    }
    for (const score of ethics.slice(1)) {
      const values = PRICES.map((nokPerServing) =>
        valueForMoney({ ethics: score, nokPerServing })!,
      );
      for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThan(values[i - 1]!);
    }
  });

  it("har ingen verdi når etikken eller prisen mangler eller er ugyldig", () => {
    for (const ethics of [undefined, null, Number.NaN, -1, 100.1])
      expect(valueForMoney({ ethics, nokPerServing: 10 })).toBeUndefined();
    for (const nokPerServing of [undefined, null, Number.NaN, 0])
      expect(valueForMoney({ ethics: 80, nokPerServing })).toBeUndefined();
  });
});

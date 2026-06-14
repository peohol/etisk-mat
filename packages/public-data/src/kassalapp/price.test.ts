import { describe, expect, it } from "vitest";
import { productToPricePerKg } from "./price";

describe("productToPricePerKg", () => {
  it("vektvarer: regner direkte til kr/kg (g, kg, hg)", () => {
    expect(productToPricePerKg({ currentPrice: 24.9, weight: 1000, weightUnit: "g" })).toMatchObject({
      ok: true,
      nokPerKg: 24.9,
      basis: "weight",
    });
    expect(productToPricePerKg({ currentPrice: 50, weight: 2, weightUnit: "kg" })).toMatchObject({
      ok: true,
      nokPerKg: 25,
    });
    // 5 hg = 0,5 kg → 60 kr/kg.
    expect(productToPricePerKg({ currentPrice: 30, weight: 5, weightUnit: "hg" })).toMatchObject({
      ok: true,
      nokPerKg: 60,
    });
  });

  it("volumvarer: bruker tetthet (kg/l) for ml/dl/l", () => {
    const r = productToPricePerKg({ currentPrice: 24.9, weight: 1, weightUnit: "l" }, { densityGramPerMl: 1.03 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.basis).toBe("volume");
      expect(r.nokPerKg).toBeCloseTo(24.9 / 1.03, 5);
      expect(r.packageKg).toBeCloseTo(1.03, 5);
    }
  });

  it("volumvarer uten tetthet → missing_density (gjetter ikke)", () => {
    expect(productToPricePerKg({ currentPrice: 24.9, weight: 1, weightUnit: "l" })).toEqual({
      ok: false,
      reason: "missing_density",
    });
  });

  it("stykkvarer: bruker gram-per-stykk (6 egg × 60 g = 0,36 kg → 100 kr/kg)", () => {
    const r = productToPricePerKg({ currentPrice: 36, weight: 6, weightUnit: "stk" }, { gramPerPiece: 60 });
    expect(r).toMatchObject({ ok: true, nokPerKg: 100, basis: "piece" });
  });

  it("godtar Kassalapps engelske enhet «piece» (ikke bare norske aliaser)", () => {
    // Avocado 2pk: weight_unit "piece", 2 stk × 150 g = 0,3 kg → 30/0,3 = 100 kr/kg.
    const r = productToPricePerKg({ currentPrice: 30, weight: 2, weightUnit: "piece" }, { gramPerPiece: 150 });
    expect(r).toMatchObject({ ok: true, nokPerKg: 100, basis: "piece" });
  });

  it("stykkvarer uten gram-per-stykk → missing_gram_per_piece", () => {
    expect(productToPricePerKg({ currentPrice: 36, weight: 6, weightUnit: "stk" })).toEqual({
      ok: false,
      reason: "missing_gram_per_piece",
    });
  });

  it("avviser manglende/uplausibel pris, manglende vekt og ukjent enhet", () => {
    expect(productToPricePerKg({ currentPrice: 0, weight: 1, weightUnit: "kg" })).toEqual({ ok: false, reason: "missing_price" });
    expect(productToPricePerKg({ currentPrice: null, weight: 1, weightUnit: "kg" })).toEqual({ ok: false, reason: "missing_price" });
    expect(productToPricePerKg({ currentPrice: 10, weight: 0, weightUnit: "kg" })).toEqual({ ok: false, reason: "missing_weight" });
    expect(productToPricePerKg({ currentPrice: 10, weight: 1, weightUnit: "boks" })).toEqual({ ok: false, reason: "unknown_unit" });
  });
});

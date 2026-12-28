import { describe, expect, it } from "vitest";
import { drainedShareOf, type PricedProductInput } from "./price";

const EAN = "7035620045745";
const offer = (overrides: Partial<PricedProductInput> = {}): PricedProductInput =>
  ({
    name: "Bønner Sorte Økol 380g",
    weight: 380,
    weight_unit: "g",
    category: [{ id: 1, depth: 1, name: "Hermetiske grønnsaker" }],
    current_price: 20,
    ingredients: "Økologiske sorte bønner 61 %, vann, salt.",
    ...overrides,
  }) as PricedProductInput;
const without = { ingredients: "Sorte bønner, vann, salt." };

describe("drainedShareOf (#910)", () => {
  it("bruker andelen produsenten oppgir", () => {
    expect(drainedShareOf(EAN, [offer(), offer(without)])).toEqual({
      ok: true,
      fraction: 0.61,
      basis: "producer",
    });
  });

  it("oppgitt avrent vekt går foran: 240 g av 400 g er 0,6", () => {
    const stated = offer({ name: "Kikerter 400g, avrent vekt 240g", weight: 400 });
    expect(drainedShareOf(EAN, [stated, offer({ name: "Kikerter", weight: 400 })])).toEqual({
      ok: true,
      fraction: 0.6,
      basis: "stated",
    });
  });

  it("uten andel, og for butikkenes egne koder, er den ukjent", () => {
    expect(drainedShareOf(EAN, [offer(without)])).toEqual({
      ok: false,
      reason: "drained_weight_unknown",
    });
    expect(drainedShareOf("2000000000008", [offer()])).toEqual({
      ok: false,
      reason: "invalid_barcode",
    });
  });
});

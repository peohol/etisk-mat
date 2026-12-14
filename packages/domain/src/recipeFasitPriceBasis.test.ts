import { describe, expect, it } from "vitest";
import { IngredientPriceSnapshot } from "./priceSnapshot";
import { FasitPriceBasis, buildFasitPriceBasis, diffFasitPriceBasis } from "./recipeFasit";

function row(ingredientId: string, id: string, extra: Partial<IngredientPriceSnapshot> = {}) {
  return IngredientPriceSnapshot.parse({
    ingredientId,
    productName: "Vare",
    nokPerKg: 100,
    currency: "NOK",
    packageWeight: 1,
    packageUnit: "kg",
    weightSource: "field",
    basis: "weight",
    retrievedAt: "2026-12-14T00:00:00Z",
    sourceRecordId: "src-kassalapp",
    origin: "agent",
    lookupKey: "7038010055652",
    rationale: "Vanlig hverdagsvare.",
    createdBy: "test",
    id,
    createdAt: "2026-12-14T00:00:00Z",
    retractedAt: null,
    retractedReason: null,
    ...extra,
  });
}

const A1 = "00000000-0000-4000-8000-000000000001";
const A2 = "00000000-0000-4000-8000-000000000002";
const B1 = "00000000-0000-4000-8000-000000000003";
const C1 = "00000000-0000-4000-8000-000000000004";

describe("prisgrunnlaget fasiten regnes mot (#628)", () => {
  it("sorterer radene på ingrediens, så samme rader gir samme fil", () => {
    const basis = buildFasitPriceBasis([row("ing-b", B1), row("ing-a", A1)], "t", "DB");
    expect(basis.snapshots.map((r) => r.ingredientId)).toEqual(["ing-a", "ing-b"]);
  });

  it("avviser tilbaketrukne rader og to rader for samme ingrediens", () => {
    const retracted = row("ing-a", A1, {
      retractedAt: "2026-12-14T01:00:00Z",
      retractedReason: "x",
    });
    expect(
      FasitPriceBasis.safeParse({ exportedAt: "t", source: "DB", snapshots: [retracted] }).success,
    ).toBe(false);
    expect(
      FasitPriceBasis.safeParse({
        exportedAt: "t",
        source: "DB",
        snapshots: [row("ing-a", A1), row("ing-a", A2)],
      }).success,
    ).toBe(false);
  });

  it("finner ny, endret og fjernet pris ut fra rad-id-ene", () => {
    const committed = [row("ing-a", A1), row("ing-b", B1)];
    expect(diffFasitPriceBasis(committed, committed)).toEqual({
      added: [],
      changed: [],
      removed: [],
    });
    expect(diffFasitPriceBasis(committed, [row("ing-a", A2), row("ing-c", C1)])).toEqual({
      added: ["ing-c"],
      changed: ["ing-a"],
      removed: ["ing-b"],
    });
  });
});

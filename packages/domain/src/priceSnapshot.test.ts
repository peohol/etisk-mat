import { describe, expect, it } from "vitest";
import {
  currentPriceSnapshots,
  IngredientPriceSnapshot,
  NewIngredientPriceSnapshot,
} from "./priceSnapshot";

const base = {
  ingredientId: "ing-mvt-bulgur",
  ean: "7038010000737",
  productName: "Bulgur 1kg",
  store: "Meny",
  nokPerKg: 40,
  currency: "NOK" as const,
  sourcePrice: 40,
  packageWeight: 1,
  packageUnit: "kg",
  weightSource: "field" as const,
  basis: "weight" as const,
  url: null,
  retrievedAt: "2026-12-09T03:00:00.000Z",
  sourceRecordId: "src-kassalapp" as const,
  origin: "agent" as const,
  lookupKey: "7038010000737",
  rationale: "Vanlig hverdagsbulgur.",
  createdBy: "tråd A",
};

function snap(id: string, createdAt: string, extra: Partial<IngredientPriceSnapshot> = {}) {
  return IngredientPriceSnapshot.parse({
    ...base,
    id,
    createdAt,
    retractedAt: null,
    retractedReason: null,
    ...extra,
  });
}

describe("versjonerte prisrader", () => {
  it("krever kilde, opphav og begrunnelse ved ny versjon", () => {
    expect(NewIngredientPriceSnapshot.safeParse(base).success).toBe(true);
    expect(
      NewIngredientPriceSnapshot.safeParse({ ...base, sourceRecordId: "src-annet" }).success,
    ).toBe(false);
    expect(NewIngredientPriceSnapshot.safeParse({ ...base, rationale: "" }).success).toBe(false);
    expect(NewIngredientPriceSnapshot.safeParse({ ...base, nokPerKg: 0 }).success).toBe(false);
  });

  it("gjeldende versjon er den nyeste som ikke er trukket tilbake", () => {
    const old = snap("00000000-0000-4000-8000-000000000001", "2026-12-01T00:00:00Z", {
      nokPerKg: 30,
    });
    const newer = snap("00000000-0000-4000-8000-000000000002", "2026-12-05T00:00:00Z", {
      nokPerKg: 45,
    });
    const retracted = snap("00000000-0000-4000-8000-000000000003", "2026-12-08T00:00:00Z", {
      nokPerKg: 99,
      retractedAt: "2026-12-08T01:00:00Z",
      retractedReason: "Underkjent.",
    });
    const current = currentPriceSnapshots([retracted, old, newer]);
    expect(current.get("ing-mvt-bulgur")?.nokPerKg).toBe(45);
  });

  it("ingen gjeldende versjon når alle er trukket tilbake", () => {
    const only = snap("00000000-0000-4000-8000-000000000001", "2026-12-01T00:00:00Z", {
      retractedAt: "2026-12-02T00:00:00Z",
      retractedReason: "Underkjent.",
    });
    expect(currentPriceSnapshots([only]).size).toBe(0);
  });
});

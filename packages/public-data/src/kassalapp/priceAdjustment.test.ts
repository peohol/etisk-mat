import { describe, expect, it } from "vitest";
import type { IngredientPriceSnapshot, PriceObservation } from "@etisk-mat/domain";
import { priceIndexChange } from "../ssb/priceIndex";
import type { SsbPriceIndexSnapshot } from "../ssb/rawSchema";
import { ssbPriceIndexSnapshot } from "../ssb/snapshot";
import { applyPriceAge } from "./priceAdjustment";
import { expandPriceSnapshots } from "./priceExpansion";
import { kassalappPriceSelection } from "./priceList";

/**
 * Fasiten er regnet for hånd fra SSBs publiserte tall i tabell 14700 (lest 26.12.2026):
 *   Tomater (01.1.7.2_2): august 2026 = 106,7, november 2026 = 111,1.
 *   Melon (01.1.6.5_2): august 2026 = 85,0, november 2026 = 89,2.
 *   Brokkoli, blomkål og andre kålgrønnsaker (01.1.7.1_2): ingen tall før januar 2026. Gruppen over,
 *   Ferske blad- og kålgrønnsaker (01.1.7.1), har tall.
 */
const NOW = new Date("2026-12-26T10:00:00Z");

const price = (extra: Partial<PriceObservation>): PriceObservation => ({
  ingredientId: "ing-mvt-tomat",
  ean: "2000406400006",
  productName: "Tomater Kg",
  store: "SPAR",
  nokPerKg: 59.9,
  currency: "NOK",
  packageWeight: 1,
  packageUnit: "kg",
  weightSource: "field",
  basis: "weight",
  sourcePriceDate: "2026-08-19T07:01:03+00:00",
  retrievedAt: "2026-12-26T08:15:33+00:00",
  ...extra,
});

describe("justering av gamle priser med SSB-indeksen", () => {
  it("en fersk pris brukes som den er", () => {
    const fresh = price({ sourcePriceDate: "2026-12-20T08:00:00Z" });
    expect(applyPriceAge(fresh, NOW)).toEqual({ observation: fresh });
  });

  it("en gammel pris følger varegruppen til siste publiserte måned", () => {
    // 59,90 × 111,1 ÷ 106,7 = 62,37.
    const { observation, adjustment } = applyPriceAge(price({}), NOW);
    expect(observation?.nokPerKg).toBe(62.37);
    expect(adjustment).toMatchObject({
      kind: "adjusted",
      storeNokPerKg: 59.9,
      groupCode: "01.1.7.2_2",
      groupLabel: "Tomater",
      fromMonth: "2026M08",
      toMonth: "2026M11",
    });
  });

  it("i spennet følger hovedvaren justeringen, mens andre varer får det videste", () => {
    // Vannmelon: 24,90 × 89,2 ÷ 85,0 = 26,13. 34,90 × 89,2 ÷ 85,0 = 36,62.
    const melon = { ingredientId: "ing-mvt-vannmelon", nokPerKg: 24.9 };
    const mainIsLow = price({ ...melon, nokPerKgLow: 24.9, nokPerKgHigh: 34.9 });
    expect(applyPriceAge(mainIsLow, NOW).observation).toMatchObject({
      nokPerKg: 26.13,
      nokPerKgLow: 26.13,
      nokPerKgHigh: 36.62,
    });
    // Den billigste varen kan ha en fersk pris, så den settes ikke opp.
    const mainIsHigh = price({ ...melon, nokPerKgLow: 20, nokPerKgHigh: 24.9 });
    expect(applyPriceAge(mainIsHigh, NOW).observation).toMatchObject({
      nokPerKgLow: 20,
      nokPerKgHigh: 26.13,
    });
  });

  it("over tre år: varen mangler pris", () => {
    expect(applyPriceAge(price({ sourcePriceDate: "2023-08-03T05:00:43Z" }), NOW)).toEqual({
      observation: null,
      adjustment: { kind: "expired" },
    });
  });

  it("ukjent dato: prisen brukes uendret og merkes", () => {
    const undated = price({ sourcePriceDate: null });
    expect(applyPriceAge(undated, NOW)).toEqual({
      observation: undated,
      adjustment: { kind: "unadjusted", reason: "unknown_date" },
    });
  });
});

describe("prisindeksen", () => {
  const index = (rows: SsbPriceIndexSnapshot["rows"]): SsbPriceIndexSnapshot => ({
    ...ssbPriceIndexSnapshot,
    months: ["2026M08", "2026M09", "2026M10", "2026M11"],
    rows,
  });
  const change = (now: string, snapshot?: SsbPriceIndexSnapshot, date = "2026-08-19T07:00:00Z") =>
    priceIndexChange("01.1.7.2_2", date, new Date(now), snapshot);

  it("bruker gruppen over når undergruppen mangler tall for måneden prisen gjaldt", () => {
    const old = priceIndexChange("01.1.7.1_2", "2025-06-15T00:00:00Z", NOW);
    expect(old).toMatchObject({ groupCode: "01.1.7.1", fromMonth: "2025M06", toMonth: "2026M11" });
  });

  it("nye måneder endrer ikke en pris regnet ut for en tidligere dag", () => {
    const rows = [{ groupCode: "01.1.7.2_2", groupLabel: "Tomater", index: [100, 110, 120, 130] }];
    // I november er oktober siste hele måned, også når indeksen siden har fått november.
    expect(change("2026-11-15T00:00:00Z", index(rows))).toMatchObject({
      factor: 1.2,
      toMonth: "2026M10",
    });
  });

  it("gir ingen justering uten en nyere måned enn prisen, eller før serien begynner", () => {
    expect(change("2026-09-05T00:00:00Z")).toBeNull();
    expect(change("2026-12-26T00:00:00Z", undefined, "2020-01-01T00:00:00Z")).toBeNull();
    expect(change("2026-12-26T00:00:00Z", index([]))).toBeNull();
  });
});

describe("prisgrunnlaget med gamle priser", () => {
  const row = (extra: Partial<PriceObservation>): IngredientPriceSnapshot => ({
    ...price(extra),
    sourceRecordId: "src-kassalapp",
    origin: "agent",
    lookupKey: "2000406400006:hel",
    rationale: "Test",
    createdBy: "test",
    id: "00000000-0000-4000-8000-000000000001",
    createdAt: "2026-12-26T08:15:33Z",
    retractedAt: null,
    retractedReason: null,
  });

  it("prisbeviset sier at prisen er anslått, og oppgir SSB", () => {
    const prices = expandPriceSnapshots([row({})], { now: NOW });
    const [evidence] = prices.evidenceByIngredientId.get("ing-mvt-tomat")!;
    expect(evidence).toMatchObject({ value: 62.37 });
    expect(evidence!.claim).toContain("Anslått pris");
    expect(evidence!.claim).toContain("59.9 kr/kg 2026-08-19");
    expect(evidence!.notes).toContain("Statistisk sentralbyrå");
    expect(evidence!.confidence).toBeLessThan(0.5);
    // Butikkprisen er bevart.
    expect(prices.storedByIngredientId.get("ing-mvt-tomat")?.nokPerKg).toBe(59.9);
  });

  it("en for gammel pris erstattes ikke av den committede reserven", () => {
    const { ingredientId } = kassalappPriceSelection[0]!;
    const prices = expandPriceSnapshots(
      [row({ ingredientId, sourcePriceDate: "2023-08-03T05:00:43Z" })],
      { now: NOW },
    );
    expect(prices.observationByIngredientId.has(ingredientId)).toBe(false);
    expect(prices.evidenceByIngredientId.has(ingredientId)).toBe(false);
    expect(prices.adjustmentByIngredientId.get(ingredientId)).toEqual({ kind: "expired" });
  });

  it("cache-nøkkelen endres når prisen blir gammel", () => {
    const at = (now: string) => expandPriceSnapshots([row({})], { now: new Date(now) }).signature;
    expect(at("2026-10-01T00:00:00Z")).not.toBe(at("2026-12-26T00:00:00Z"));
    expect(at("2026-12-01T00:00:00Z")).toBe(at("2026-12-26T00:00:00Z"));
  });
});

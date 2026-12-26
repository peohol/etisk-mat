import { describe, expect, it } from "vitest";
import { EvidenceItem } from "./evidence";
import { IngredientPriceSnapshot } from "./priceSnapshot";
import {
  FasitClimateBasis,
  FasitPriceBasis,
  buildFasitClimateBasis,
  buildFasitPriceBasis,
  diffFasitClimateBasis,
  diffFasitPriceBasis,
} from "./recipeFasit";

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

function climate(subjectId: string, value: number, extra: Partial<EvidenceItem> = {}) {
  return EvidenceItem.parse({
    id: `ev-pn-co2e-${subjectId}`,
    subjectType: "ingredient",
    subjectId,
    claim: `${value} kg CO2e per kg`,
    dimension: "environment",
    value,
    valueUnit: "kg_co2e",
    valueBasis: "per_kg",
    source: {
      id: `srcm-${subjectId}`,
      sourceRecordId: "src-poore-nemecek-2018",
      sourceType: "scientific_publication",
      title: "Poore & Nemecek (2018)",
      retrievedAt: "2026-06-10T00:00:00.000Z",
      retrievalMethod: "manual",
      reliabilityTier: "high",
    },
    confidence: 0.8,
    retrievedAt: "2026-06-10T00:00:00.000Z",
    ...extra,
  });
}

describe("klimagrunnlaget fasiten regnes mot (#635)", () => {
  const dill = climate("ing-mvt-dill", 0.53);
  const chili = climate("ing-chili", 0.53);
  const oldPrice = climate("ing-mvt-dill", 40, {
    id: "ev-price",
    dimension: "price",
    valueUnit: "nok",
  });

  it("tar bare med bevisene skåringen bruker, sortert på ingrediens", () => {
    const basis = buildFasitClimateBasis([dill, oldPrice, chili], "t", "DB");
    expect(basis.evidence.map((e) => e.subjectId)).toEqual(["ing-chili", "ing-mvt-dill"]);
    expect(basis.evidence.every((e) => e.dimension === "environment")).toBe(true);
  });

  it("avviser en fil med prisbevis eller samme bevis to ganger", () => {
    const parse = (evidence: EvidenceItem[]) =>
      FasitClimateBasis.safeParse({ exportedAt: "t", source: "DB", evidence }).success;
    expect(parse([dill, chili])).toBe(true);
    expect(parse([dill, oldPrice])).toBe(false);
    expect(parse([dill, dill])).toBe(false);
  });

  it("finner nye, endrede og fjernede klimabevis, også nytt tall under samme id", () => {
    expect(diffFasitClimateBasis([dill, chili], [chili, oldPrice, dill])).toEqual({
      added: [],
      changed: [],
      removed: [],
    });
    expect(
      diffFasitClimateBasis(
        [dill, chili],
        [climate("ing-mvt-dill", 0.6), climate("ing-lime", 0.39)],
      ),
    ).toEqual({ added: ["ing-lime"], changed: ["ing-mvt-dill"], removed: ["ing-chili"] });
  });
});

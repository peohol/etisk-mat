import { describe, expect, it } from "vitest";
import { buildGapFillEvidence, isApprovableInAdmin } from "./gap-fill-evidence";
import type { AgentGapFillEntry } from "./agent-gap-fill-suggestions";

const NOW = "2026-07-01T12:00:00.000Z";

function entry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "k",
    ingredientId: "ing-mvt-ingefar",
    ingredientName: "Ingefær",
    dimension: "price",
    lookupKey: "ingefær",
    confidence: 0.7,
    rationale: "…",
    provenanceRunId: "run-1",
    acquisition: { dimension: "price", status: "acquired", nokPerKg: 89, productName: "Ingefær" },
    ...overrides,
  };
}

describe("buildGapFillEvidence", () => {
  it("pris → ett kildebelagt nok/per_kg-bevis (kr/kg fra kilden)", () => {
    const [ev, ...rest] = buildGapFillEvidence(entry(), NOW);
    expect(rest).toHaveLength(0);
    expect(ev).toMatchObject({
      subjectType: "ingredient",
      subjectId: "ing-mvt-ingefar",
      dimension: "price",
      value: 89,
      valueUnit: "nok",
      valueBasis: "per_kg",
    });
    expect(ev!.source.sourceType).toBe("manual_entry");
    // KILDEN er «Kassalapp» (et vareutvalg) – IKKE «Kassalapp – <enkeltprodukt>». Det representative
    // produktet nevnes kun som spor i claim/freeText.
    expect(ev!.source.title).toBe("Kassalapp");
    // Deterministisk id → idempotent gjen-godkjenning.
    expect(ev!.id).toBe("ev-admin-ing-mvt-ingefar-nok-per_kg");
  });

  it("pris med «typisk spenn» → bærer valueLow/valueHigh, kilde forblir «Kassalapp»", () => {
    const [ev] = buildGapFillEvidence(
      entry({
        ingredientId: "ing-mvt-bulgurgryn",
        ingredientName: "Bulgurgryn",
        acquisition: {
          dimension: "price",
          status: "acquired",
          nokPerKg: 21.9,
          nokPerKgLow: 21.9,
          nokPerKgHigh: 30,
          bandSampleSize: 4,
          productName: "Hasat Bulgur 1kg",
        },
      }),
      NOW,
    );
    expect(ev).toMatchObject({ value: 21.9, valueLow: 21.9, valueHigh: 30, valueSampleSize: 4 });
    expect(ev!.source.title).toBe("Kassalapp");
    expect(ev!.claim).not.toContain("Kassalapp – Hasat Bulgur");
  });

  it("miljø → de fem P&N-per-kg-bevisene (kg CO2e, areal, forsuring, eutrofiering, vann)", () => {
    const items = buildGapFillEvidence(
      entry({
        dimension: "environment",
        ingredientId: "ing-kikerter",
        ingredientName: "Kikerter",
        acquisition: { dimension: "environment", status: "acquired", product: "Other Pulses" },
      }),
      NOW,
    );
    expect(items).toHaveLength(5);
    expect(items.every((ev) => ev.dimension === "environment")).toBe(true);
    expect(items.map((ev) => ev.valueUnit).sort()).toEqual(
      ["g_po4e", "g_so2e", "kg_co2e", "l_water_scarcity", "m2_land"].sort(),
    );
  });

  it("mangler tall/mapping → tomt (kan ikke godkjennes)", () => {
    expect(buildGapFillEvidence(entry({ acquisition: { dimension: "price" } }), NOW)).toHaveLength(0);
    expect(isApprovableInAdmin(entry({ acquisition: { dimension: "price" } }))).toBe(false);
    expect(isApprovableInAdmin(entry())).toBe(true);
  });

  it("velferd/næring materialiseres ikke her (egne spor)", () => {
    expect(buildGapFillEvidence(entry({ dimension: "welfare" }), NOW)).toHaveLength(0);
    expect(buildGapFillEvidence(entry({ dimension: "nutrition" }), NOW)).toHaveLength(0);
  });
});

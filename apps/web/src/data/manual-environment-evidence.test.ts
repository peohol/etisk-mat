import { describe, expect, it } from "vitest";
import { buildPooreNemecekEvidence } from "@etisk-mat/impact";
import {
  buildManualEnvironmentEvidence,
  currentManualEnvironmentSource,
} from "./manual-environment-evidence";

const NOW = "2026-07-06T12:00:00.000Z";

describe("buildManualEnvironmentEvidence", () => {
  it("bygger ett per_kg-bevis per utfylt indikator, med egendefinert kilde (uten sourceRecordId)", () => {
    const items = buildManualEnvironmentEvidence({
      ingredientId: "ing-x",
      source: {
        sourceTitle: "Nature Scientific Data (2025)",
        sourceUrl: "https://www.nature.com/articles/s41597-025-05016-6",
        values: { climate: 0.9, land: 0.4 },
      },
      now: NOW,
    });
    expect(items).toHaveLength(2);
    expect(items.every((ev) => ev.dimension === "environment" && ev.valueBasis === "per_kg")).toBe(true);
    expect(items.map((ev) => ev.valueUnit).sort()).toEqual(["kg_co2e", "m2_land"]);
    // Egendefinert kilde = ikke et kuratert datasett → INGEN sourceRecordId (det er dette skåringen bruker
    // for å la kilden overstyre P&N).
    expect(items.every((ev) => ev.source.sourceRecordId === undefined)).toBe(true);
    expect(items.every((ev) => ev.source.title === "Nature Scientific Data (2025)")).toBe(true);
    // Deterministisk id → idempotent gjen-lagring.
    expect(items.find((ev) => ev.valueUnit === "kg_co2e")?.id).toBe("ev-manual-env-ing-x-kg_co2e");
  });

  it("hopper over indikatorer uten verdi", () => {
    const items = buildManualEnvironmentEvidence({
      ingredientId: "ing-x",
      source: { sourceTitle: "Kilde", values: { water: 120 } },
      now: NOW,
    });
    expect(items).toHaveLength(1);
    expect(items[0]!.valueUnit).toBe("l_water");
  });
});

describe("currentManualEnvironmentSource", () => {
  it("leser en lagret egendefinert kilde tilbake (tur-retur)", () => {
    const built = buildManualEnvironmentEvidence({
      ingredientId: "ing-x",
      source: {
        sourceTitle: "Min kilde",
        sourceUrl: "https://example.com/a",
        values: { climate: 1.2, eutrophication: 3.4 },
      },
      now: NOW,
    });
    const read = currentManualEnvironmentSource(built);
    expect(read).toEqual({
      sourceTitle: "Min kilde",
      sourceUrl: "https://example.com/a",
      values: { climate: 1.2, eutrophication: 3.4 },
    });
  });

  it("returnerer null for kuratert (P&N) miljødata (har sourceRecordId)", () => {
    const pn = buildPooreNemecekEvidence({
      ingredientId: "ing-x",
      product: "Other Pulses",
      label: "Belgvekster",
    });
    expect(currentManualEnvironmentSource(pn)).toBeNull();
  });
});

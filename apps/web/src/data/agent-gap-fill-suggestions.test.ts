import { describe, expect, it } from "vitest";
import {
  buildGapFillReviewItems,
  gapKey,
  type AgentGapFillEntry,
} from "./agent-gap-fill-suggestions";

function priceEntry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "ing-mvt-ingefar__price",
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

function envEntry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "ing-kikerter__environment",
    ingredientId: "ing-kikerter",
    ingredientName: "Kikerter",
    dimension: "environment",
    lookupKey: "kikerter",
    confidence: 0.6,
    rationale: "…",
    provenanceRunId: "run-2",
    acquisition: { dimension: "environment", status: "acquired", product: "Other Pulses" },
    ...overrides,
  };
}

describe("buildGapFillReviewItems", () => {
  it("viser pris + miljø i klartekst, uten sjargong eller kommandoer", () => {
    const items = buildGapFillReviewItems([priceEntry(), envEntry()]);
    expect(items).toHaveLength(2);
    const price = items.find((i) => i.dimension === "price")!;
    expect(price.problem).toBe("«Ingefær» mangler pris.");
    expect(price.found).toContain("89 kr/kg");
    const env = items.find((i) => i.dimension === "environment")!;
    expect(env.problem).toBe("«Kikerter» mangler klima- og miljøtall.");
    // Ingen interne begreper i klartekst-visningen.
    const blob = JSON.stringify(items);
    for (const jargon of ["Other Pulses", "P&N", "lookupKey", "acquire", "pnpm", "fixture"]) {
      expect(blob).not.toContain(jargon);
    }
  });

  it("skjuler forslag som allerede er lagt inn (godkjent)", () => {
    const approved = new Set([gapKey("ing-mvt-ingefar", "price")]);
    const items = buildGapFillReviewItems([priceEntry(), envEntry()], approved);
    expect(items.map((i) => i.dimension)).toEqual(["environment"]);
  });

  it("skjuler forslag admin har valgt bort (dismissed)", () => {
    const dismissed = new Set([gapKey("ing-kikerter", "environment")]);
    const items = buildGapFillReviewItems([priceEntry(), envEntry()], new Set(), dismissed);
    expect(items.map((i) => i.dimension)).toEqual(["price"]);
  });

  it("hopper over dimensjoner som ikke kan godkjennes herfra (velferd/næring)", () => {
    const welfare = priceEntry({ dimension: "welfare", key: "x__welfare" });
    const nutrition = priceEntry({ dimension: "nutrition", key: "x__nutrition" });
    expect(buildGapFillReviewItems([welfare, nutrition])).toHaveLength(0);
  });

  it("hopper over et prisforslag uten et kr/kg-tall", () => {
    const noPrice = priceEntry({ acquisition: { dimension: "price", status: "no_match" } });
    expect(buildGapFillReviewItems([noPrice])).toHaveLength(0);
  });
});

import { describe, expect, it } from "vitest";
import {
  resolveGapFillSuggestions,
  summarizeAcquisition,
  type AgentGapFillEntry,
} from "./agent-gap-fill-suggestions";

function entry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "ing-mvt-melk__price",
    ingredientId: "ing-mvt-melk",
    ingredientName: "Melk",
    dimension: "price",
    lookupKey: "melk",
    confidence: 0.6,
    rationale: "Søkenavn i Kassalapp.",
    provenanceRunId: "run-1",
    acquisition: { dimension: "price", source: "kassalapp", status: "acquired", nokPerKg: 20 },
    ...overrides,
  };
}

describe("summarizeAcquisition", () => {
  it("pris viser kr/kg-tallet", () => {
    expect(summarizeAcquisition({ dimension: "price", status: "acquired", nokPerKg: 20 })).toContain(
      "20 kr/kg",
    );
  });

  it("næring viser kilde-match (tallet materialiseres ved godkjenning)", () => {
    const summary = summarizeAcquisition({
      dimension: "nutrition",
      status: "acquired",
      match: { ingredientId: "ing-mvt-melk", foodName: "Melk, lett" },
    });
    expect(summary).toContain("Melk, lett");
    expect(summary).toContain("materialiseres ved godkjenning");
  });

  it("miljø viser P&N-produktet", () => {
    expect(
      summarizeAcquisition({ dimension: "environment", status: "acquired", product: "Milk" }),
    ).toContain("Milk");
  });

  it("velferd peker til kildedyr-sporet", () => {
    expect(summarizeAcquisition({ dimension: "welfare" })).toContain("kildedyr-sporet");
  });

  it("manglende kandidat gir en tydelig tekst", () => {
    expect(summarizeAcquisition(undefined)).toContain("Ingen deterministisk kandidat");
  });
});

describe("resolveGapFillSuggestions", () => {
  it("beriker med dimensjons-etikett, kandidat-oppsummering og approve-kommando", () => {
    const resolved = resolveGapFillSuggestions([entry()])[0]!;
    expect(resolved.dimensionLabel).toBe("Pris");
    expect(resolved.candidateSummary).toContain("20 kr/kg");
    expect(resolved.approveCommand).toBe(
      "pnpm agent gap-fill approve --ingredient ing-mvt-melk --dimension price",
    );
  });

  it("sorterer stabilt på ingrediens så dimensjon", () => {
    const resolved = resolveGapFillSuggestions([
      entry({ key: "b__welfare", ingredientId: "ing-b", dimension: "welfare" }),
      entry({ key: "a__price", ingredientId: "ing-a", dimension: "price" }),
      entry({ key: "a__nutrition", ingredientId: "ing-a", dimension: "nutrition" }),
    ]);
    expect(resolved.map((r) => `${r.ingredientId}/${r.dimension}`)).toEqual([
      "ing-a/nutrition",
      "ing-a/price",
      "ing-b/welfare",
    ]);
  });
});

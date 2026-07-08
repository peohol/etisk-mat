import { describe, expect, it } from "vitest";
import { Ingredient } from "@etisk-mat/domain";
import { buildGapFillPreview } from "./gap-fill-preview";
import type { AgentGapFillEntry } from "./agent-gap-fill-suggestions";

const TS = "2026-06-01T00:00:00.000Z";

function ingredient(id: string): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: "Bønnespirer",
    slug: "bonnespirer",
    category: "grønnsak",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function entry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "k",
    ingredientId: "ing-uten-impact-bevis",
    ingredientName: "Bønnespirer",
    dimension: "environment",
    lookupKey: "bønnespirer",
    confidence: 0.7,
    rationale: "…",
    provenanceRunId: "run-1",
    ...overrides,
  };
}

describe("buildGapFillPreview", () => {
  it("miljø: viser de konkrete verdiene som legges inn og hva som fortsatt mangler", () => {
    const preview = buildGapFillPreview(
      entry({
        acquisition: { dimension: "environment", status: "acquired", product: "Other Pulses" },
      }),
      ingredient("ing-uten-impact-bevis"),
    );
    expect(preview.willProduceResult).toBe(true);
    // Fem P&N-verdier legges inn (klima, areal, vann, forsuring, overgjødsling).
    expect(preview.willAdd).toHaveLength(5);
    expect(preview.willAdd.some((line) => line.startsWith("Klimagassutslipp:"))).toBe(true);
    // P&N dekker ikke naturmangfold/plantevernmidler → skal stå som «mangler fortsatt».
    expect(preview.stillMissing).toContain("naturmangfold og avskoging");
    expect(preview.stillMissing).toContain("belastning fra plantevernmidler");
    expect(preview.resultText).toContain("klima- og miljøskår");
  });

  it("miljø uten produktkategori: ingenting legges inn, og det sies ærlig fra", () => {
    const preview = buildGapFillPreview(
      entry({ acquisition: { dimension: "environment", status: "no_match" } }),
      ingredient("ing-uten-impact-bevis"),
    );
    expect(preview.willAdd).toEqual([]);
    expect(preview.willProduceResult).toBe(false);
    expect(preview.resultText).toMatch(/ingen klima- og miljøtall/i);
  });

  it("pris: viser kr/kg med typisk spenn, gir en synlig verdi", () => {
    const preview = buildGapFillPreview(
      entry({
        dimension: "price",
        acquisition: {
          dimension: "price",
          status: "acquired",
          nokPerKg: 42,
          nokPerKgLow: 30,
          nokPerKgHigh: 55,
        },
      }),
      null,
    );
    expect(preview.willProduceResult).toBe(true);
    expect(preview.willAdd).toEqual(["Pris: 42 kr/kg (typisk 30–55 kr/kg)"]);
    expect(preview.stillMissing).toEqual([]);
  });

  it("velferd: gir en dyrevelferdsskår", () => {
    const preview = buildGapFillPreview(entry({ dimension: "welfare" }), null);
    expect(preview.willProduceResult).toBe(true);
    expect(preview.resultText).toContain("dyrevelferdsskår");
  });
});

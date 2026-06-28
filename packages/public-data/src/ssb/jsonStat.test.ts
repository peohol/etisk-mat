import { describe, expect, it } from "vitest";
import { JsonStatDataset, parseKpiDataset } from "./jsonStat";

/**
 * Et lite, håndlaget JSON-stat2-datasett (2 grupper × 2 statistikkvariabler × 1 måned) som lar oss
 * verifisere steglengde-/indeks-matematikken uavhengig av det ekte SSB-svaret. Verdiene ligger
 * rad-major over id-rekkefølgen [G, C, T]: flat(g,c,t) = g*2 + c*1 + t*1.
 */
function miniDataset(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    version: "2.0",
    class: "dataset",
    label: "Testtabell",
    source: "Testkilde",
    updated: "2026-06-10T06:00:00Z",
    role: { time: ["T"], metric: ["C"] },
    id: ["G", "C", "T"],
    size: [2, 2, 1],
    dimension: {
      G: {
        label: "gruppe",
        category: {
          index: { x: 0, y: 1 },
          label: { x: "Gruppe X", y: "Gruppe Y" },
        },
      },
      C: {
        label: "statistikkvariabel",
        category: {
          index: { KpiIndMnd: 0, Tolvmanedersendring: 1 },
          label: {
            KpiIndMnd: "Konsumprisindeks (2025=100)",
            Tolvmanedersendring: "12-måneders endring (prosent)",
          },
        },
      },
      T: { label: "måned", category: { index: { "2026M05": 0 }, label: { "2026M05": "2026M05" } } },
    },
    value: [100, 1.5, 200, 2.5],
    ...overrides,
  };
}

describe("parseKpiDataset", () => {
  it("plukker ut riktig celle per (gruppe × statistikkvariabel) for måneden", () => {
    const parsed = parseKpiDataset(JsonStatDataset.parse(miniDataset()));
    expect(parsed.period.code).toBe("2026M05");
    expect(parsed.updated).toBe("2026-06-10T06:00:00Z");
    expect(parsed.contentLabels.KpiIndMnd).toBe("Konsumprisindeks (2025=100)");
    expect(parsed.groups).toEqual([
      { code: "x", label: "Gruppe X", byContent: { KpiIndMnd: 100, Tolvmanedersendring: 1.5 } },
      { code: "y", label: "Gruppe Y", byContent: { KpiIndMnd: 200, Tolvmanedersendring: 2.5 } },
    ]);
  });

  it("finner varegruppe-dimensjonen uavhengig av navn (den som verken er tid eller metrikk)", () => {
    // Bytt dimensjonsnavnet G→Konsumgrp (som i den avsluttede tabell 03013): skal fortsatt fungere.
    const renamed = miniDataset() as Record<string, unknown>;
    const dim = renamed.dimension as Record<string, unknown>;
    dim.Konsumgrp = dim.G;
    delete dim.G;
    renamed.id = ["Konsumgrp", "C", "T"];
    const parsed = parseKpiDataset(JsonStatDataset.parse(renamed));
    expect(parsed.groups.map((g) => g.code)).toEqual(["x", "y"]);
  });

  it("markerer manglende celler (status) som null, ikke som 0", () => {
    // flat-indeks 3 = (g=y, c=Tolvmanedersendring) → mangler.
    const parsed = parseKpiDataset(JsonStatDataset.parse(miniDataset({ status: { "3": "." } })));
    expect(parsed.groups[1]?.byContent.Tolvmanedersendring).toBeNull();
    expect(parsed.groups[1]?.byContent.KpiIndMnd).toBe(200);
  });

  it("krever nøyaktig én måned (avviser flere perioder)", () => {
    const multi = miniDataset({
      size: [2, 2, 2],
      dimension: {
        ...(miniDataset() as { dimension: Record<string, unknown> }).dimension,
        T: {
          category: {
            index: { "2026M04": 0, "2026M05": 1 },
            label: { "2026M04": "2026M04", "2026M05": "2026M05" },
          },
        },
      },
      value: [100, 1.5, 101, 1.6, 200, 2.5, 201, 2.6],
    });
    expect(() => parseKpiDataset(JsonStatDataset.parse(multi))).toThrow(/én måned/);
  });
});

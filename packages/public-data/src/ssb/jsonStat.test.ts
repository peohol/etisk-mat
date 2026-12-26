import { describe, expect, it } from "vitest";
import { JsonStatDataset, parseKpiDataset } from "./jsonStat";

/**
 * Et lite, håndlaget JSON-stat2-datasett (2 grupper × 1 statistikkvariabel × 2 måneder), så steglengdene kan
 * verifiseres uavhengig av det ekte SSB-svaret. Verdiene ligger rad-major: flat(g, t) = g*2 + t.
 */
function miniDataset(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    version: "2.0",
    class: "dataset",
    label: "Testtabell",
    updated: "2026-06-10T06:00:00Z",
    role: { time: ["T"], metric: ["C"] },
    id: ["G", "C", "T"],
    size: [2, 1, 2],
    dimension: {
      G: { category: { index: { x: 0, y: 1 }, label: { x: "Gruppe X", y: "Gruppe Y" } } },
      C: {
        category: {
          index: { KpiIndMnd: 0 },
          label: { KpiIndMnd: "Konsumprisindeks (2025=100)" },
        },
      },
      T: {
        category: {
          index: { "2026M04": 0, "2026M05": 1 },
          label: { "2026M04": "2026M04", "2026M05": "2026M05" },
        },
      },
    },
    value: [100, 101, 200, 202],
    ...overrides,
  };
}
const parse = (dataset: unknown) => parseKpiDataset(JsonStatDataset.parse(dataset));

describe("parseKpiDataset", () => {
  it("gir serien per varegruppe i samme rekkefølge som månedene", () => {
    expect(parse(miniDataset())).toEqual({
      tableTitle: "Testtabell",
      updated: "2026-06-10T06:00:00Z",
      months: ["2026M04", "2026M05"],
      contentLabel: "Konsumprisindeks (2025=100)",
      groups: [
        { code: "x", label: "Gruppe X", values: [100, 101] },
        { code: "y", label: "Gruppe Y", values: [200, 202] },
      ],
    });
  });

  it("finner varegruppe-dimensjonen uavhengig av navn og plassering", () => {
    // Tid først: flat(t, c, g) = t*2 + g.
    const { dimension } = miniDataset() as { dimension: Record<string, unknown> };
    const { G, ...rest } = dimension;
    const parsed = parse(
      miniDataset({
        dimension: { ...rest, Konsumgrp: G },
        id: ["T", "C", "Konsumgrp"],
        value: [100, 200, 101, 202],
      }),
    );
    expect(parsed.groups.map((g) => g.values)).toEqual([
      [100, 101],
      [200, 202],
    ]);
  });

  it("markerer manglende celler (status) som null, ikke som 0", () => {
    // flat-indeks 2 = (y, 2026M04).
    const parsed = parse(miniDataset({ status: { "2": "." }, value: [100, 101, 0, 202] }));
    expect(parsed.groups[1]?.values).toEqual([null, 202]);
  });

  it("avviser flere statistikkvariabler", () => {
    const { dimension } = miniDataset() as { dimension: Record<string, unknown> };
    const two = miniDataset({
      size: [2, 2, 2],
      dimension: {
        ...dimension,
        C: { category: { index: { a: 0, b: 1 }, label: { a: "a", b: "b" } } },
      },
      value: [1, 2, 3, 4, 5, 6, 7, 8],
    });
    expect(() => parse(two)).toThrow(/én statistikkvariabel/);
  });
});

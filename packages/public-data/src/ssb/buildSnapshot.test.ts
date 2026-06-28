import { describe, expect, it } from "vitest";
import { buildSnapshotRows } from "./buildSnapshot";
import type { ParsedKpiDataset } from "./jsonStat";

function parsedWithIndex(indexValue: number | null): ParsedKpiDataset {
  return {
    tableTitle: "14700: Konsumprisindeks",
    source: "Statistisk sentralbyrå",
    updated: "2026-06-10T06:00:00Z",
    period: { code: "2026M05", label: "2026M05" },
    contentLabels: { KpiIndMnd: "Konsumprisindeks (2025=100)" },
    groups: [
      {
        code: "01.1.2",
        label: "Kjøtt (IV)",
        byContent: {
          KpiIndMnd: indexValue,
          Tolvmanedersendring: 5,
          Manedsendring: -0.7,
          KpiVektMnd: 18.1,
        },
      },
    ],
  };
}

describe("buildSnapshotRows", () => {
  it("bygger en rad fra en plausibel konsumprisindeks", () => {
    const rows = buildSnapshotRows(parsedWithIndex(102.2));
    expect(rows).toEqual([
      {
        groupCode: "01.1.2",
        groupLabel: "Kjøtt (IV)",
        index: 102.2,
        monthlyChangePct: -0.7,
        yearlyChangePct: 5,
        weightPerMille: 18.1,
      },
    ]);
  });

  it("avviser manglende konsumprisindeks (null)", () => {
    expect(() => buildSnapshotRows(parsedWithIndex(null))).toThrow(/mangler konsumprisindeks/);
  });

  it("avviser en transient/uplausibel 0-indeks (SSBs revisjonsvindu, Codex P2)", () => {
    expect(() => buildSnapshotRows(parsedWithIndex(0))).toThrow(/uplausibel/);
  });

  it("avviser en negativ indeks", () => {
    expect(() => buildSnapshotRows(parsedWithIndex(-1))).toThrow(/uplausibel/);
  });
});

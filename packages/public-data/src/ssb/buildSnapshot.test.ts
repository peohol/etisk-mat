import { describe, expect, it } from "vitest";
import { buildSnapshotRows } from "./buildSnapshot";

const rows = (...values: (number | null)[]) =>
  buildSnapshotRows({
    tableTitle: "14700: Konsumprisindeks",
    updated: "2026-06-10T06:00:00Z",
    months: values.map((_, i) => `2026M0${i + 1}`),
    contentLabel: "Konsumprisindeks (2025=100)",
    groups: [{ code: "01.1.2", label: "Kjøtt (IV)", values }],
  });

describe("buildSnapshotRows", () => {
  it("gjengir SSBs tall uendret, og lar måneder uten tall stå som null", () => {
    expect(rows(null, 101.4, 102.2)).toEqual([
      { groupCode: "01.1.2", groupLabel: "Kjøtt (IV)", index: [null, 101.4, 102.2] },
    ]);
  });

  it("avviser en gruppe uten tall for siste måned", () => {
    expect(() => rows(101.4, null)).toThrow(/mangler konsumprisindeks for siste måned/);
  });

  it("avviser 0 og negative tall (SSBs revisjonsvindu)", () => {
    expect(() => rows(0, 102.2)).toThrow(/uplausibel/);
    expect(() => rows(101.4, -1)).toThrow(/uplausibel/);
  });
});

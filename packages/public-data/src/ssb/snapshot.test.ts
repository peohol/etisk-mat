import { describe, expect, it } from "vitest";
import snapshotJson from "./fixtures/ssb-kpi-food-snapshot.json";
import { SsbPriceSnapshot, SSB_SOURCE_RECORD_ID } from "./rawSchema";
import { ssbPriceSnapshot } from "./snapshot";
import { computeSnapshotHash } from "../snapshotHash";

/** De ni matvare-undergruppene (01.1.1–01.1.9) snapshoten skal dekke, pluss kontekst-radene. */
const FOOD_SUBGROUPS = [
  "01.1.1",
  "01.1.2",
  "01.1.3",
  "01.1.4",
  "01.1.5",
  "01.1.6",
  "01.1.7",
  "01.1.8",
  "01.1.9",
];

describe("SSB-pris-snapshot (kildebelagt, KUN price)", () => {
  it("validerer mot SsbPriceSnapshot-schemaet", () => {
    expect(() => SsbPriceSnapshot.parse(snapshotJson)).not.toThrow();
  });

  it("er merket som kontrollert utvalg (ikke fullimport) fra SSB med attribusjon", () => {
    expect(ssbPriceSnapshot._meta.isFullImport).toBe(false);
    expect(ssbPriceSnapshot._meta.sourceRecordId).toBe(SSB_SOURCE_RECORD_ID);
    expect(ssbPriceSnapshot._meta.sourceRecordId).toBe("src-ssb");
    expect(ssbPriceSnapshot._meta.endpoint).toContain("data.ssb.no");
    expect(ssbPriceSnapshot._meta.tableId).toBe("14700");
    expect(ssbPriceSnapshot._meta.attribution).toContain("SSB");
    expect(ssbPriceSnapshot._meta.license).toMatch(/NLOD|CC BY/);
    expect(ssbPriceSnapshot._meta.period).toMatch(/^\d{4}M\d{2}$/);
  });

  it("har en reproduserbar snapshotHash over radene", () => {
    expect(computeSnapshotHash(ssbPriceSnapshot.rows)).toBe(ssbPriceSnapshot._meta.snapshotHash);
    expect(ssbPriceSnapshot._meta.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(ssbPriceSnapshot._meta.sourceUpdated).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("dekker alle ni matvare-undergruppene + matvarer (01.1) + totalindeks (00)", () => {
    const codes = new Set(ssbPriceSnapshot.rows.map((r) => r.groupCode));
    for (const code of [...FOOD_SUBGROUPS, "01", "01.1", "00"]) {
      expect(codes.has(code)).toBe(true);
    }
    // Rader er sortert på COICOP-kode (stabil for hashing).
    const sorted = [...ssbPriceSnapshot.rows]
      .map((r) => r.groupCode)
      .sort((a, b) => a.localeCompare(b));
    expect(ssbPriceSnapshot.rows.map((r) => r.groupCode)).toEqual(sorted);
  });

  it("bærer prisnivå (indeks) + utvikling (12 mnd) + forbruksvekt per gruppe, uendret fra SSB", () => {
    for (const row of ssbPriceSnapshot.rows) {
      expect(typeof row.index).toBe("number");
      expect(row.groupLabel.length).toBeGreaterThan(0);
      // 12-måneders endring og vekt kan i prinsippet mangle, men er tall når satt.
      if (row.yearlyChangePct !== null) expect(typeof row.yearlyChangePct).toBe("number");
      if (row.weightPerMille !== null) expect(typeof row.weightPerMille).toBe("number");
    }
    // Totalindeksens vekt er 1000 promille (hele forbruket) – en enkel sanitetssjekk på at vi leser
    // riktig celle.
    const total = ssbPriceSnapshot.rows.find((r) => r.groupCode === "00");
    expect(total?.weightPerMille).toBe(1000);
    // SSBs egne etiketter er gjengitt uendret (NLOD: ikke endre faglig innhold).
    expect(ssbPriceSnapshot.rows.find((r) => r.groupCode === "01.1.2")?.groupLabel).toContain(
      "Kjøtt",
    );
  });
});

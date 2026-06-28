import { describe, expect, it } from "vitest";
import snapshotJson from "./fixtures/helsedir-methodology-snapshot.json";
import { HelsedirMethodologySnapshot, HELSEDIR_SOURCE_RECORD_ID } from "./rawSchema";
import { helsedirMethodologySnapshot } from "./snapshot";
import { HELSEDIR_CURATED_DOCUMENTS } from "./curated";
import { computeSnapshotHash } from "../snapshotHash";

describe("Helsedir-metodikk-snapshot (kildebelagt, KUN scoring_methodology)", () => {
  it("validerer mot HelsedirMethodologySnapshot-schemaet", () => {
    expect(() => HelsedirMethodologySnapshot.parse(snapshotJson)).not.toThrow();
  });

  it("er merket som kuratert utvalg (ikke fullimport) fra Helsedirektoratet med attribusjon", () => {
    expect(helsedirMethodologySnapshot._meta.isFullImport).toBe(false);
    expect(helsedirMethodologySnapshot._meta.sourceRecordId).toBe(HELSEDIR_SOURCE_RECORD_ID);
    expect(helsedirMethodologySnapshot._meta.sourceRecordId).toBe("src-helsedir-kostrad");
    expect(helsedirMethodologySnapshot._meta.endpoint).toContain("api.helsedirektoratet.no");
    expect(helsedirMethodologySnapshot._meta.attribution).toBe("Helsedirektoratet");
    expect(helsedirMethodologySnapshot._meta.license).toMatch(/NLOD/);
  });

  it("har en reproduserbar snapshotHash over dokumentene", () => {
    expect(computeSnapshotHash(helsedirMethodologySnapshot.documents)).toBe(
      helsedirMethodologySnapshot._meta.snapshotHash,
    );
    expect(helsedirMethodologySnapshot._meta.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("dekker nøyaktig det kuraterte utvalget (curated.ts), id-sortert", () => {
    const snapshotIds = helsedirMethodologySnapshot.documents.map((d) => d.id);
    const curatedIds = HELSEDIR_CURATED_DOCUMENTS.map((d) => d.id).sort((a, b) =>
      a.localeCompare(b),
    );
    expect(snapshotIds).toEqual(curatedIds);
    // Dokumentene er id-sortert (stabilt for hashing).
    expect(snapshotIds).toEqual([...snapshotIds].sort((a, b) => a.localeCompare(b)));
  });

  it("bærer stabile, siterbare metadata uendret fra Helsedirektoratet", () => {
    for (const doc of helsedirMethodologySnapshot.documents) {
      expect(doc.title.length).toBeGreaterThan(0);
      expect(doc.url).toMatch(/^https:\/\/www\.helsedirektoratet\.no\//);
      expect(["retningslinjer", "veiledere", "rapporter"]).toContain(doc.contentType);
      expect(doc.status.length).toBeGreaterThan(0);
    }
  });
});

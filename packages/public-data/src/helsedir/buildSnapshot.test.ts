import { describe, expect, it } from "vitest";
import {
  buildHelsedirMethodologySnapshot,
  toHelsedirDocument,
  type RawHelsedirEntry,
} from "./buildSnapshot";
import { HelsedirMethodologySnapshot } from "./rawSchema";
import { computeSnapshotHash } from "../snapshotHash";

const rawEntry: RawHelsedirEntry = {
  id: "0006-0032-aaaaaaaa-0000-0000-0000-000000000000",
  tittel: "Kostråd om noe – kunnskapsgrunnlag",
  dokumentType: "Infobit",
  eier: ["Helsedirektoratet"],
  status: "Gjeldende",
  spraak: "no",
  url: "https://www.helsedirektoratet.no/rapporter/kostrad-om-noe",
  forstPublisert: "2010-12-31T00:00",
  sistFagligOppdatert: "2015-09-29T00:00",
  sistOppdatert: "2026-04-09T08:48",
  tema: ["Kostråd, anbefalt kosthold"],
};

describe("toHelsedirDocument", () => {
  it("gjengir kildemetadata uendret og setter contentType", () => {
    const doc = toHelsedirDocument(rawEntry, "rapporter");
    expect(doc.id).toBe(rawEntry.id);
    expect(doc.title).toBe("Kostråd om noe – kunnskapsgrunnlag");
    expect(doc.contentType).toBe("rapporter");
    expect(doc.owner).toBe("Helsedirektoratet");
    expect(doc.status).toBe("Gjeldende");
    // Kildedatoer gjengis rått (uten sekunder/tidssone) – ikke normalisert.
    expect(doc.lastUpdated).toBe("2026-04-09T08:48");
    expect(doc.themes).toEqual(["Kostråd, anbefalt kosthold"]);
  });

  it("faller tilbake til utgiver når eier-arrayen er tom", () => {
    const doc = toHelsedirDocument({ ...rawEntry, eier: [] }, "veiledere");
    expect(doc.owner).toBe("Helsedirektoratet");
  });

  it("setter manglende valgfrie datoer til null", () => {
    const doc = toHelsedirDocument(
      { ...rawEntry, forstPublisert: null, sistFagligOppdatert: undefined, sistOppdatert: "" },
      "rapporter",
    );
    expect(doc.firstPublished).toBeNull();
    expect(doc.lastProfessionallyUpdated).toBeNull();
    expect(doc.lastUpdated).toBeNull();
  });

  it("kaster når et påkrevd felt (id/tittel/url) mangler – fabrikkerer aldri data", () => {
    expect(() => toHelsedirDocument({ ...rawEntry, url: undefined }, "rapporter")).toThrow(
      /påkrevd felt/,
    );
    expect(() => toHelsedirDocument({ ...rawEntry, tittel: "" }, "rapporter")).toThrow(
      /påkrevd felt/,
    );
  });
});

describe("buildHelsedirMethodologySnapshot", () => {
  const retrievedAt = "2026-06-26T09:00:00.000Z";

  it("bygger en validert snapshot med reproduserbar hash over (id-sorterte) dokumenter", () => {
    const a = toHelsedirDocument(rawEntry, "rapporter");
    const b = toHelsedirDocument(
      {
        ...rawEntry,
        id: "0006-0001-bbbbbbbb-0000-0000-0000-000000000000",
        tittel: "Retningslinje",
      },
      "retningslinjer",
    );
    // Gi dem i «feil» rekkefølge for å vise at bygging sorterer stabilt på id.
    const snapshot = buildHelsedirMethodologySnapshot([a, b], { retrievedAt });

    expect(() => HelsedirMethodologySnapshot.parse(snapshot)).not.toThrow();
    expect(snapshot.documents.map((d) => d.id)).toEqual(
      [a.id, b.id].sort((x, y) => x.localeCompare(y)),
    );
    expect(computeSnapshotHash(snapshot.documents)).toBe(snapshot._meta.snapshotHash);
    expect(snapshot._meta.isFullImport).toBe(false);
    expect(snapshot._meta.sourceRecordId).toBe("src-helsedir-kostrad");
    expect(snapshot._meta.attribution).toBe("Helsedirektoratet");
    expect(snapshot._meta.license).toMatch(/NLOD/);
    expect(snapshot._meta.retrievedAt).toBe(retrievedAt);
  });

  it("er uavhengig av inn-rekkefølge (samme hash)", () => {
    const a = toHelsedirDocument(rawEntry, "rapporter");
    const b = toHelsedirDocument(
      { ...rawEntry, id: "0006-0001-bbbbbbbb-0000-0000-0000-000000000000" },
      "retningslinjer",
    );
    const h1 = buildHelsedirMethodologySnapshot([a, b], { retrievedAt })._meta.snapshotHash;
    const h2 = buildHelsedirMethodologySnapshot([b, a], { retrievedAt })._meta.snapshotHash;
    expect(h1).toBe(h2);
  });

  it("kaster på tom dokumentliste", () => {
    expect(() => buildHelsedirMethodologySnapshot([], { retrievedAt })).toThrow();
  });
});

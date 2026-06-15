import { describe, expect, it } from "vitest";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { massFactProvenanceFor } from "./ingredient-mass-provenance";

describe("massFactProvenanceFor", () => {
  it("rapsolje (Matvaretabellen) har kildebelagt, publiserbar tetthet", () => {
    // ing-mvt-rapsolje får tetthet fra «1 dl = 90 g»-porsjonen (mapFood.ts), belagt mot
    // Matvaretabellen som nå er godkjent for density.
    const provenance = massFactProvenanceFor("ing-mvt-rapsolje");
    const density = provenance.find((p) => p.attribute === "densityGramPerMl");
    expect(density).toBeDefined();
    expect(density?.publishable).toBe(true);
    expect(density?.sourceTitle).toBe("Matvaretabellen");
  });

  it("en ukjent ingrediens har ingen masse-faktatall-kilde", () => {
    expect(massFactProvenanceFor("ing-finnes-ikke")).toEqual([]);
  });

  it("alle masse-faktatall i korpuset peker på en gyldig kilde", () => {
    const massAttrs = matvaretabellenImport.attributeProvenance.filter(
      (ap) => ap.attribute === "densityGramPerMl" || ap.attribute === "gramPerPiece",
    );
    expect(massAttrs.length).toBeGreaterThan(0);
    for (const ap of massAttrs) {
      if (ap.subjectId === undefined) continue;
      const provenance = massFactProvenanceFor(ap.subjectId);
      const match = provenance.find((p) => p.attribute === ap.attribute);
      expect(match?.sourceTitle).toBe("Matvaretabellen");
    }
  });
});

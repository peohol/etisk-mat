import { describe, expect, it } from "vitest";
import {
  KASSALAPP_NONREPRESENTATIVE_MARKERS,
  uncuratedNameSearchExcludes,
} from "./nameSearchExclusions";

describe("uncuratedNameSearchExcludes (Fase A-funn #6)", () => {
  it("inkluderer alltid de globale ikke-representative markørene", () => {
    const excludes = uncuratedNameSearchExcludes("paprika");
    for (const marker of KASSALAPP_NONREPRESENTATIVE_MARKERS) {
      expect(excludes).toContain(marker);
    }
  });

  it("legger til falske sammensetninger for søkeordet («erter» → utelukk «kikert»)", () => {
    expect(uncuratedNameSearchExcludes("erter")).toContain("kikert");
    // Gjelder også varianter som inneholder søkeordet («gule erter»).
    expect(uncuratedNameSearchExcludes("gule erter")).toContain("kikert");
  });

  it("hopper over unntaket når søkenavnet SELV er den falske sammensetningen", () => {
    // Et søk på kikerter skal selvsagt treffe kikert-produkter.
    expect(uncuratedNameSearchExcludes("kikerter")).not.toContain("kikert");
    // …men beholder de øvrige unntakene for ord som fortsatt gjelder.
    expect(uncuratedNameSearchExcludes("mandelmel")).not.toContain("mandel");
    expect(uncuratedNameSearchExcludes("mandelmel")).toContain("melk");
  });

  it("er case-/whitespace-tolerant på søkenavnet", () => {
    expect(uncuratedNameSearchExcludes("  Erter ")).toContain("kikert");
  });
});

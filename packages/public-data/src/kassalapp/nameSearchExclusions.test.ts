import { describe, expect, it } from "vitest";
import {
  KASSALAPP_NONREPRESENTATIVE_MARKERS,
  KASSALAPP_UNCURATED_SEARCH_MARKERS,
  uncuratedNameSearchExcludes,
} from "./nameSearchExclusions";

describe("uncuratedNameSearchExcludes (Fase A-funn #6)", () => {
  it("inkluderer søkemarkørene for et nøytralt søkenavn", () => {
    const excludes = uncuratedNameSearchExcludes("paprika");
    for (const marker of KASSALAPP_UNCURATED_SEARCH_MARKERS) {
      expect(excludes).toContain(marker);
    }
  });

  it("harde søkemarkører utelater baby/snack (legitime råvarenavn: babyspinat, snackstomater)", () => {
    // Den FULLE lista (mykt bånd-utvalg) beholder dem; den harde porten gjør ikke.
    expect(KASSALAPP_NONREPRESENTATIVE_MARKERS).toContain("baby");
    expect(KASSALAPP_NONREPRESENTATIVE_MARKERS).toContain("snack");
    expect(KASSALAPP_UNCURATED_SEARCH_MARKERS).not.toContain("baby");
    expect(KASSALAPP_UNCURATED_SEARCH_MARKERS).not.toContain("snack");
    expect(uncuratedNameSearchExcludes("spinat")).not.toContain("baby");
  });

  it("hopper over markører som inngår i selve søkenavnet («grøtris» skal treffe grøtris)", () => {
    expect(uncuratedNameSearchExcludes("grøtris")).not.toContain("grøt");
    expect(uncuratedNameSearchExcludes("kremost")).not.toContain("mos");
    // …men et nøytralt søk beholder markørene («ris» luker fortsatt grøt-produkter).
    expect(uncuratedNameSearchExcludes("ris")).toContain("grøt");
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

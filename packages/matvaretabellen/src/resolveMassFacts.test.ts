import { describe, expect, it } from "vitest";
import { AttributeProvenance, EvidenceItem } from "@etisk-mat/domain";
import { resolveIngredientMassFacts } from "./resolveMassFacts";

const TS = "2026-06-15T00:00:00.000Z";

describe("resolveIngredientMassFacts", () => {
  it("henter tetthet fra Matvaretabellen (primær) for rapsolje (1 dl = 90 g ⇒ 0,90)", () => {
    const result = resolveIngredientMassFacts("ing-rapsolje", "Rapsolje", TS);
    expect(result?.source).toBe("matvaretabellen");
    expect(result?.densityGramPerMl).toBe(0.9);
    expect(result?.matchedFoodName).toBe("Rapsolje");
    // Bevis + attributt-provenance validerer og peker på Matvaretabellen.
    expect(result?.evidence.every((e) => EvidenceItem.parse(e))).toBe(true);
    const ap = result?.attributeProvenance.find((a) => a.attribute === "densityGramPerMl");
    expect(ap).toBeDefined();
    expect(() => AttributeProvenance.parse(ap)).not.toThrow();
    expect(ap?.value).toBe(0.9);
    expect(ap?.evidenceIds).toHaveLength(1);
    expect(result?.evidence[0]?.source.sourceRecordId).toBe("src-matvaretabellen");
  });

  it("faller tilbake på FAO når Matvaretabellen mangler varen (maisolje)", () => {
    // maisolje finnes ikke i test-snapshoten, men i den kuraterte FAO-aliasen.
    const result = resolveIngredientMassFacts("ing-maisolje", "maisolje", TS);
    expect(result?.source).toBe("fao");
    expect(result?.densityGramPerMl).toBe(0.922);
    expect(result?.evidence[0]?.source.sourceRecordId).toBe("src-fao-infoods-density");
  });

  it("returnerer undefined når ingen godkjent kilde dekker ingrediensen", () => {
    expect(resolveIngredientMassFacts("ing-x", "Fantasivare uten kilde", TS)).toBeUndefined();
  });

  it("henter standardvekt per stk fra Matvaretabellen for gulrot (1 stk = 80 g)", () => {
    // Gulrot har ingen «dl»-porsjon (ingen tetthet), men en ekte «stk»-porsjon → gramPerPiece.
    const result = resolveIngredientMassFacts("ing-gulrot", "Gulrot", TS);
    expect(result?.source).toBe("matvaretabellen");
    expect(result?.densityGramPerMl).toBeUndefined();
    expect(result?.gramPerPiece).toBe(80);
    const ap = result?.attributeProvenance.find((a) => a.attribute === "gramPerPiece");
    expect(ap?.value).toBe(80);
  });
});

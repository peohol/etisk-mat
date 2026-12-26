import { describe, expect, it } from "vitest";
import { AttributeProvenance, EvidenceItem } from "@etisk-mat/domain";
import { gramPerBreadSliceFor, resolveIngredientMassFacts } from "./resolveMassFacts";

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

  it("masse-faktatall-resolveren dekker IKKE limesaft (låner nå tetthet via ADR 0130, ikke FAO)", () => {
    // Tidligere (ADR 0127) lånte limesaft tetthet fra FAO «Orange juice». Nå låner den fra sitronsaft
    // via det deklarative datalånet (ADR 0130), så FAO-aliaset er fjernet og denne resolveren gir
    // undefined for limesaft. Lånet testes i domenet (ingredientDataBorrow) og web-laget.
    expect(resolveIngredientMassFacts("ing-limesaft", "Limesaft", TS)).toBeUndefined();
  });

  it("utleder skje-tetthet (ADR 0126) for et krydder uten dl/FAO: pepper «1 ts = 3 g» → 0,6", () => {
    const result = resolveIngredientMassFacts("ing-pepper", "Pepper", TS);
    expect(result?.source).toBe("matvaretabellen");
    expect(result?.densityGramPerMl).toBe(0.6);
    const ap = result?.attributeProvenance.find((a) => a.attribute === "densityGramPerMl");
    expect(ap?.value).toBe(0.6);
  });

  it("gir IKKE skje-tetthet til en FAO-dekket vare med foldet (diakritikkløst) navn (Codex P2)", () => {
    // «hvitlokspulver» (uten ø) matcher Matvaretabellen-raden «Hvitløkspulver» via fuzzy-match, men det
    // eksakte FAO-alias-oppslaget på det foldede navnet bommer. Skje-fallbacken må da IKKE gi den
    // feilaktige teskje-tettheten (0,8 g/ml) – den må falle på FAO-aliaset (matchet rad) i stedet.
    const folded = resolveIngredientMassFacts("ing-hvitlokspulver", "hvitlokspulver", TS);
    expect(folded?.densityGramPerMl).not.toBe(0.8);
    // Skrivemåten med ø treffer FAO direkte (0,32) – kontroll på at FAO fortsatt vinner.
    const diacritic = resolveIngredientMassFacts("ing-hvitlokspulver", "hvitløkspulver", TS);
    expect(diacritic?.source).toBe("fao");
    expect(diacritic?.densityGramPerMl).toBe(0.32);
  });

  it("fletter FAO-tetthet inn i Matvaretabellens stk-fakta for jalapeño (Codex P2, ADR 0127)", () => {
    // Jalapeño matcher Matvaretabellen (stk = 14 g) MEN har ingen tetthet der. FAO-aliaset «Chili, red»
    // skal flettes inn, så resolveren gir BÅDE gramPerPiece OG densityGramPerMl (speiler mapRow) – ellers
    // kan en live/utkast-jalapeño ikke veie ml, og kildekortet kan ikke attribuere FAO-tettheten.
    const result = resolveIngredientMassFacts("ing-mvt-jalape-o", "Jalapeño", TS);
    expect(result?.source).toBe("matvaretabellen");
    expect(result?.gramPerPiece).toBe(14);
    expect(result?.densityGramPerMl).toBe(0.5);
    // Tetthets-attributtet er belagt mot FAO, stk-attributtet mot Matvaretabellen.
    const densAp = result?.attributeProvenance.find((a) => a.attribute === "densityGramPerMl");
    const pieceAp = result?.attributeProvenance.find((a) => a.attribute === "gramPerPiece");
    expect(densAp?.value).toBe(0.5);
    expect(pieceAp?.value).toBe(14);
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

describe("gramPerBreadSliceFor (ADR 0184 pkt. 13)", () => {
  it("leser smør per brødskive fra Matvaretabellen, og gjetter ikke for andre varer", () => {
    expect(gramPerBreadSliceFor("Smør")).toBe(5); // 08.005: «pr brødskive» = 5 g
    expect(gramPerBreadSliceFor("Olivenolje")).toBeUndefined();
    expect(gramPerBreadSliceFor("Fantasivare uten kilde")).toBeUndefined();
  });
});

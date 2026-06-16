import { describe, expect, it } from "vitest";
import { EvidenceItem } from "@etisk-mat/domain";
import {
  buildPooreNemecekEvidence,
  POORE_NEMECEK_PRODUCT_NAMES,
  pooreNemecekProductCategory,
  pooreNemecekProducts,
  suggestPooreNemecekProduct,
} from "./pooreNemecek";
import {
  ACQUIRED_POORE_NEMECEK_SELECTION,
  pipelineEnvironmentEvidenceByIngredientId,
  pooreNemecekEnvironmentEvidenceByIngredientId,
  POORE_NEMECEK_SELECTION,
} from "./index";

describe("Poore & Nemecek-snapshot (uttrukket fra datasett S2)", () => {
  it("har de uttrukne produktkategoriene med fem per-kg-metrikker", () => {
    expect(pooreNemecekProducts.length).toBeGreaterThanOrEqual(40);
    for (const p of pooreNemecekProducts) {
      for (const key of ["kgCo2ePerKg", "m2LandPerKg", "gSo2ePerKg", "gPo4ePerKg", "lWaterScarcityPerKg"] as const) {
        expect(typeof p[key]).toBe("number");
        expect(p[key]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("reproduserer de verifiserte fasitverdiene (regresjon mot «Results - Retail Weight», Mean)", () => {
    const byName = new Map(pooreNemecekProducts.map((p) => [p.product, p] as const));
    expect(byName.get("Root Vegetables")?.kgCo2ePerKg).toBeCloseTo(0.43, 5);
    expect(byName.get("Other Pulses")?.m2LandPerKg).toBeCloseTo(15.57, 5);
    expect(byName.get("Tofu")?.gSo2ePerKg).toBeCloseTo(6.7, 5);
    expect(byName.get("Fish (farmed)")?.gPo4ePerKg).toBeCloseTo(235.12, 5);
    expect(byName.get("Oatmeal")?.lWaterScarcityPerKg).toBeCloseTo(18786.2, 4);
  });
});

describe("buildPooreNemecekEvidence", () => {
  it("bygger fem gyldige miljøbevis (per_kg, environment, godkjent kilde)", () => {
    const evidence = buildPooreNemecekEvidence({
      ingredientId: "ing-test",
      product: "Root Vegetables",
      label: "Gulrot (Root Vegetables)",
    });
    expect(evidence).toHaveLength(5);
    for (const e of evidence) {
      expect(() => EvidenceItem.parse(e)).not.toThrow();
      expect(e.dimension).toBe("environment");
      expect(e.valueBasis).toBe("per_kg");
      expect(e.subjectId).toBe("ing-test");
      expect(e.source.sourceRecordId).toBe("src-poore-nemecek-2018");
    }
    expect(evidence.map((e) => e.valueUnit).sort()).toEqual(
      ["g_po4e", "g_so2e", "kg_co2e", "l_water_scarcity", "m2_land"].sort(),
    );
    const climate = evidence.find((e) => e.valueUnit === "kg_co2e");
    expect(climate?.value).toBeCloseTo(0.43, 5);
  });

  it("kaster på ukjent P&N-produktkategori", () => {
    expect(() =>
      buildPooreNemecekEvidence({ ingredientId: "x", product: "Finnes Ikke", label: "x" }),
    ).toThrow(/Ukjent P&N-produktkategori/);
  });
});

describe("suggestPooreNemecekProduct", () => {
  it("foreslår kategori fra norske nøkkelord", () => {
    expect(suggestPooreNemecekProduct("Squash")).toBe("Other Vegetables");
    expect(suggestPooreNemecekProduct("Løk")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("Hvitløk")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("Melk")).toBe("Milk");
    expect(suggestPooreNemecekProduct("Olivenolje")).toBe("Olive Oil");
    expect(suggestPooreNemecekProduct("Hvetemel")).toBe("Wheat & Rye (Bread)");
  });

  it("faller tilbake på ingredienskategorien når navnet ikke treffer et nøkkelord", () => {
    expect(suggestPooreNemecekProduct("Ukjentkornvare", "korn")).toBe("Wheat & Rye (Bread)");
    expect(suggestPooreNemecekProduct("Ukjentmeieri", "meieri")).toBe("Milk");
  });

  it("gir undefined uten treff (krever da eksplisitt --product)", () => {
    expect(suggestPooreNemecekProduct("Zxcvbnm")).toBeUndefined();
  });

  it("matcher ASCII-slugnavn (diakritikk-folding, ADR 0086-oppfølging)", () => {
    // Auto-innhentingen mater nå slug-utledede ASCII-navn; folding gjør at de treffer aksentreglene.
    expect(suggestPooreNemecekProduct("lok")).toBe("Onions & Leeks");
    expect(suggestPooreNemecekProduct("hvitlok")).toBe("Onions & Leeks");
    // Dokumenterte hull skal fortsatt avvises på den foldede formen (smor → /smør/).
    expect(suggestPooreNemecekProduct("smor", "meieri")).toBeUndefined();
  });

  it("foreslår ALDRI for dokumenterte hull (salt/krydder/urter/meierifett), selv med kategori (ADR 0074)", () => {
    // Regresjon (Codex P2): matcheren skal ikke fabrikkere en kategori for varer ADR 0074 lister
    // som hull – heller eksplisitt --product-review enn et auto-mappet, oppdiktet miljøbevis.
    expect(suggestPooreNemecekProduct("Salt", "annet")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Pepper", "krydder_urter")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Muskatnøtt", "krydder_urter")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Basilikum", "grønnsak")).toBeUndefined();
    expect(suggestPooreNemecekProduct("Smør", "meieri")).toBeUndefined();
  });
});

describe("korpus-dekning + integritet (ADR 0074)", () => {
  it("alle mappinger (kuratert + auto-hentet) peker på en gyldig P&N-kategori og er unike", () => {
    const all = [...POORE_NEMECEK_SELECTION, ...ACQUIRED_POORE_NEMECEK_SELECTION];
    const ids = new Set<string>();
    for (const s of all) {
      expect(POORE_NEMECEK_PRODUCT_NAMES).toContain(s.product);
      expect(ids.has(s.ingredientId)).toBe(false);
      ids.add(s.ingredientId);
    }
  });

  it("innhentingsagenten har utvidet dekningen til storparten av Matvaretabellen-korpuset", () => {
    // Var 4 mvt-ingredienser før agenten; nå skal storparten være dekket.
    expect(pipelineEnvironmentEvidenceByIngredientId.size).toBeGreaterThanOrEqual(18);
    // Regresjon: kuratert gulrot beholder sitt klimabevis.
    const gulrot = pooreNemecekEnvironmentEvidenceByIngredientId.get("ing-mvt-gulrot") ?? [];
    expect(
      gulrot.some((e) => e.valueUnit === "kg_co2e" && e.value !== undefined && Math.abs(e.value - 0.43) < 1e-6),
    ).toBe(true);
    // Ny dekning via agenten: squash har nå P&N-miljøbevis.
    expect(pipelineEnvironmentEvidenceByIngredientId.has("ing-mvt-squash")).toBe(true);
  });

  it("korpuset har nå full miljø-indikatordekning (P&N + AGRIBALYSE-økotoks + DeDuCE-biodiversitet)", () => {
    for (const id of ["ing-mvt-squash", "ing-mvt-lok", "ing-mvt-melk"]) {
      const units = new Set((pipelineEnvironmentEvidenceByIngredientId.get(id) ?? []).map((e) => e.valueUnit));
      expect(units.has("kg_co2e")).toBe(true); // P&N (klima)
      expect(units.has("l_water_scarcity")).toBe(true); // P&N (vann)
      expect(units.has("ctue_ecotox")).toBe(true); // AGRIBALYSE (økotoksisitet/pesticider)
      expect(units.has("biodiversity_risk")).toBe(true); // DeDuCE (biodiversitet)
    }
  });
});

describe("pooreNemecekProductCategory (ADR 0076)", () => {
  it("avleder entydig ingredienskategori fra P&N-produktet", () => {
    expect(pooreNemecekProductCategory("Root Vegetables")).toBe("grønnsak");
    expect(pooreNemecekProductCategory("Brassicas")).toBe("grønnsak");
    expect(pooreNemecekProductCategory("Apples")).toBe("frukt");
    expect(pooreNemecekProductCategory("Other Pulses")).toBe("belgfrukt");
    expect(pooreNemecekProductCategory("Oatmeal")).toBe("korn");
    expect(pooreNemecekProductCategory("Olive Oil")).toBe("fett_olje");
    expect(pooreNemecekProductCategory("Milk")).toBe("meieri");
    expect(pooreNemecekProductCategory("Fish (farmed)")).toBe("fisk_skalldyr");
    expect(pooreNemecekProductCategory("Bovine Meat (beef herd)")).toBe("kjøtt");
  });

  it("returnerer undefined for produkter uten entydig kategori (→ behold «annet»)", () => {
    expect(pooreNemecekProductCategory("Coffee")).toBeUndefined();
    expect(pooreNemecekProductCategory("Dark Chocolate")).toBeUndefined();
    expect(pooreNemecekProductCategory("Tofu")).toBeUndefined();
    expect(pooreNemecekProductCategory("Cane Sugar")).toBeUndefined();
    expect(pooreNemecekProductCategory("Ukjent Produkt")).toBeUndefined();
  });
});

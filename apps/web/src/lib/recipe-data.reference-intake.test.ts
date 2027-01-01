import { describe, expect, it } from "vitest";
import {
  DEFAULT_REFERENCE_CATEGORY,
  formatReferencePercent,
  percentOfReferenceIntake,
} from "@etisk-mat/scoring";
import { lasagneView } from "./recipe-data.fixtures";

/**
 * «Næringsinnhold»-kortet viser nå BÅDE per porsjon og per 100 g (ADR 0102). Vakt for at hver
 * næringsrad bærer en `amountPer100g`, at per-100-g-faktoren er konsistent (rettens iboende
 * sammensetning skalerer alle rader likt), og at «% av anbefalt daglig inntak» kan beregnes.
 */
describe("oppskrift: næringsinnhold per 100 g + % av anbefalt inntak", () => {
  it("hver næringsrad har en positiv amountPer100g", () => {
    const view = lasagneView;
    const rows = view.nutritionRows;
    expect(rows).not.toBeNull();
    for (const row of rows!) {
      expect(row.amountPer100g, row.label).toBeGreaterThan(0);
      expect(Number.isFinite(row.amountPer100g), row.label).toBe(true);
    }
  });

  it("per-100-g-faktoren er den samme for alle rader (felles rettmasse)", () => {
    const view = lasagneView;
    const rows = (view.nutritionRows ?? []).filter((r) => r.amountPerServing > 0);
    expect(rows.length).toBeGreaterThan(1);
    const reference = rows[0]!;
    const factor = reference.amountPer100g / reference.amountPerServing;
    expect(factor).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.amountPer100g / row.amountPerServing, row.label).toBeCloseTo(factor, 6);
    }
  });

  it("energi per porsjon gir en fornuftig «% av anbefalt inntak»", () => {
    const view = lasagneView;
    const energy = (view.nutritionRows ?? []).find((r) => r.sourceUnit === "kcal");
    expect(energy).toBeDefined();
    const pct = percentOfReferenceIntake(
      "kcal",
      energy!.amountPerServing,
      DEFAULT_REFERENCE_CATEGORY,
    );
    expect(pct).not.toBeNull();
    // En porsjon dekker en del av, men ikke et helt døgns energi (sanity-bånd).
    expect(pct!.percent).toBeGreaterThan(0);
    expect(pct!.percent).toBeLessThan(100);
    // To gjeldende siffer + norsk desimalkomma (ADR 0102-oppfølging): heltall eller «X,Y %».
    expect(formatReferencePercent(pct!.percent)).toMatch(/^\d+(,\d+)? %$/);
  });

  it("vitamin A vises én gang, i samme enhet som anbefalt inntak (#846)", () => {
    const rows = (lasagneView.nutritionRows ?? []).filter((r) => r.label.startsWith("Vitamin A"));
    expect(rows.map((r) => [r.label, r.sourceUnit])).toEqual([["Vitamin A", "µg_vitamin_a_re"]]);
  });

  it("mangler referanseverdi → ingen prosent (men absoluttverdien vises fortsatt)", () => {
    // En enhet uten referanse i kategorien gir null (vi finner ingen slik i radene, så vi sjekker
    // direkte at oppslaget er robust).
    expect(percentOfReferenceIntake("kg_co2e", 1, DEFAULT_REFERENCE_CATEGORY)).toBeNull();
  });
});

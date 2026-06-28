import { describe, expect, it } from "vitest";
import { AttributeProvenance, EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import type { SourceRecord } from "@etisk-mat/domain";
import { assessRecipePublishability } from "@etisk-mat/scoring";
import { findSourceRecord } from "@etisk-mat/sources";
import {
  faoDensityRows,
  findFaoDensityRow,
  findFaoDensityRows,
  resolveRowDensity,
  resolveSourcedDensity,
} from "./density";

const TS = "2026-06-15T00:00:00.000Z";

describe("FAO-tetthetssnapshot", () => {
  it("er ikke tomt og hver rad validerer", () => {
    expect(faoDensityRows.length).toBeGreaterThan(100);
    for (const row of faoDensityRows) {
      expect(() => FaoRowOk(row)).not.toThrow();
    }
  });

  it("har en direkte g/ml-verdi for en kjent vare", () => {
    const soya = findFaoDensityRow("Oil, vegetable, soya");
    expect(soya?.densityGramPerMl).toBe(0.927);
    expect(resolveRowDensity(soya!)).toEqual({ gramPerMl: 0.927, basis: "density_g_per_ml" });
  });

  it("faller tilbake på spesifikk vekt når g/ml mangler", () => {
    const rapeseedOil = findFaoDensityRow("Oil, rapeseed (at 20 C)");
    expect(rapeseedOil?.densityGramPerMl).toBeUndefined();
    expect(rapeseedOil?.specificGravity).toBe(0.92);
    expect(resolveRowDensity(rapeseedOil!)).toEqual({ gramPerMl: 0.92, basis: "specific_gravity" });
  });

  it("returnerer undefined for en rad med kun intervall", () => {
    const coffee = findFaoDensityRow("Coffee, roasted (beans)");
    expect(coffee?.densityRange).toEqual([0.35, 0.38]);
    expect(resolveRowDensity(coffee!)).toBeUndefined();
  });

  it("findFaoDensityRow er undefined ved tvetydig navn, men findFaoDensityRows gir alle", () => {
    // «Milk, liquid, whole» finnes i flere FAO-seksjoner.
    expect(findFaoDensityRows("Milk, liquid, whole").length).toBeGreaterThan(1);
    expect(findFaoDensityRow("Milk, liquid, whole")).toBeUndefined();
  });
});

describe("resolveSourcedDensity", () => {
  it("bygger gyldig bevis + attributt-provenance for en direkte g/ml-verdi", () => {
    const sd = resolveSourcedDensity({
      ingredientId: "ing-soyaolje",
      foodName: "Oil, vegetable, soya",
      label: "Soyaolje",
    });
    expect(sd.densityGramPerMl).toBe(0.927);
    expect(sd.basis).toBe("density_g_per_ml");
    // Bevis og provenance validerer mot domeneskjemaene.
    expect(() => EvidenceItem.parse(sd.evidence)).not.toThrow();
    expect(() => AttributeProvenance.parse(sd.attributeProvenance)).not.toThrow();
    expect(sd.evidence.valueUnit).toBe("g_per_ml");
    expect(sd.evidence.value).toBe(0.927);
    expect(sd.evidence.source.sourceRecordId).toBe("src-fao-infoods-density");
    expect(sd.attributeProvenance.attribute).toBe("densityGramPerMl");
    expect(sd.attributeProvenance.evidenceIds).toEqual([sd.evidence.id]);
    expect(sd.attributeProvenance.value).toBe(0.927);
    expect(sd.attributeProvenance.confidence).toBe(0.9);
  });

  it("setter lavere default-confidence når verdien hviler på spesifikk vekt", () => {
    const sd = resolveSourcedDensity({
      ingredientId: "ing-rapsolje",
      foodName: "Oil, rapeseed (at 20 C)",
      label: "Rapsolje",
    });
    expect(sd.densityGramPerMl).toBe(0.92);
    expect(sd.basis).toBe("specific_gravity");
    expect(sd.attributeProvenance.confidence).toBe(0.8);
  });

  it("kaster på ukjent og på intervall-bare navn", () => {
    expect(() => resolveSourcedDensity({ ingredientId: "x", foodName: "Finnes ikke" })).toThrow();
    expect(() =>
      resolveSourcedDensity({ ingredientId: "x", foodName: "Coffee, roasted (beans)" }),
    ).toThrow();
  });
});

describe("ende-til-ende: FAO-tetthet passerer masse-/kildegaten", () => {
  const ingredientId = "ing-soyaolje";
  const sd = resolveSourcedDensity({
    ingredientId,
    foodName: "Oil, vegetable, soya",
    label: "Soyaolje",
  });

  const ingredient: Ingredient = Ingredient.parse({
    id: ingredientId,
    canonicalName: "Soyaolje",
    slug: "soyaolje",
    category: "fett_olje",
    densityGramPerMl: sd.densityGramPerMl,
    evidenceIds: [sd.evidence.id],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });

  const recipe: Recipe = Recipe.parse({
    id: "recipe-density-demo",
    title: "Demo med ml-olje",
    slug: "demo-ml-olje",
    servings: 2,
    ingredients: [
      {
        ingredientId,
        displayQuantity: 100,
        displayUnit: "ml",
        canonicalQuantity: 100,
        canonicalUnit: "ml",
        optional: false,
      },
    ],
    source: { id: "src-x", sourceType: "manual_entry", title: "demo", retrievedAt: TS },
    steps: ["Varm oljen."],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });

  function run(densityRecord: SourceRecord | undefined) {
    return assessRecipePublishability({
      recipe,
      ingredientsById: new Map([[ingredient.id, ingredient]]),
      attributeProvenance: [sd.attributeProvenance],
      evidence: [],
      evidenceById: new Map([[sd.evidence.id, sd.evidence]]),
      sourceMetadataById: new Map(),
      sourceRecordsById: new Map(densityRecord ? [[densityRecord.id, densityRecord]] : []),
      requiredDimension: "nutrition",
    });
  }

  it("ml-linjen blir publiserbar med den ekte, density-godkjente FAO-kilden", () => {
    const fao = findSourceRecord("src-fao-infoods-density");
    expect(fao?.allowedForDimensions).toContain("density");
    expect(run(fao).massProvenance.publishable).toBe(true);
  });

  it("blokkeres når kilden ikke er registrert (ingen density-godkjenning)", () => {
    expect(run(undefined).massProvenance.publishable).toBe(false);
  });
});

/** Liten hjelper: kaster hvis raden ikke har minst ett tetthets-/spesifikk-vekt-felt. */
function FaoRowOk(row: (typeof faoDensityRows)[number]): void {
  const hasAny =
    row.densityGramPerMl !== undefined ||
    row.densityRange !== undefined ||
    row.specificGravity !== undefined ||
    row.specificGravityRange !== undefined;
  if (!hasAny) throw new Error(`Rad uten måleverdi: ${row.foodName}`);
}

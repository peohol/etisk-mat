import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  Recipe,
  SourceRecord,
} from "@etisk-mat/domain";
import { assessEvidenceSourceApproval, estimateRecipeNutrientsPerServing } from "@etisk-mat/scoring";
import snapshotJson from "./fixtures/matvaretabellen-test-snapshot.json";
import {
  INGREDIENT_SELECTION,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MAPPED_VALUE_UNITS,
  NUTRITION_SCORE_DIMENSION,
  Snapshot,
  computeSnapshotHash,
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
} from "./index";

const TS = "2026-06-08T00:00:00.000Z";

/** De ni tillatte domeneenhetene testimporten skal dekke per ingrediens. */
const ALLOWED_UNITS = [
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_sugar",
  "g_saturated_fat",
  "g_salt",
].sort();

describe("Matvaretabellen test-snapshot (rå-schema)", () => {
  it("validerer mot Snapshot-råschemaet", () => {
    expect(() => Snapshot.parse(snapshotJson)).not.toThrow();
  });

  it("er et kontrollert utvalg (ikke fullimport) med nøyaktig de valgte matvarekodene", () => {
    // Kuratert korpus som vokser med oppskriftsimporten (ADR 0058) – men aldri en fullimport.
    expect(matvaretabellenTestSnapshot.rows.length).toBeGreaterThanOrEqual(3);
    expect(matvaretabellenTestSnapshot.rows.length).toBeLessThanOrEqual(500);
    expect(matvaretabellenTestSnapshot.rows.length).toBe(INGREDIENT_SELECTION.length);
    const foodIds = matvaretabellenTestSnapshot.rows.map((r) => r.raw.foodId).sort();
    const selectionFoodIds = INGREDIENT_SELECTION.map((s) => s.foodId).sort();
    expect(foodIds).toEqual(selectionFoodIds);
  });

  it("er merket som kontrollert testimport (ikke fullimport) fra Matvaretabellen", () => {
    expect(matvaretabellenTestSnapshot._meta.isFullImport).toBe(false);
    expect(matvaretabellenTestSnapshot._meta.sourceRecordId).toBe("src-matvaretabellen");
    expect(matvaretabellenTestSnapshot._meta.endpoint).toContain("matvaretabellen.no");
  });

  it("har en reproduserbar snapshotHash per rad", () => {
    for (const row of matvaretabellenTestSnapshot.rows) {
      expect(computeSnapshotHash(row.raw)).toBe(row.snapshotHash);
      expect(row.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }
  });
});

describe("Mapping til Ingredient", () => {
  it("mapper hver matvare til en gyldig, kildebasert Ingredient (needs_review, ikke eksempeldata)", () => {
    expect(matvaretabellenImport.ingredients.length).toBe(INGREDIENT_SELECTION.length);
    for (const ingredient of matvaretabellenImport.ingredients) {
      expect(() => Ingredient.parse(ingredient)).not.toThrow();
      expect(ingredient.isExampleData).toBe(false);
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.status).not.toBe("published");
      expect(ingredient.evidenceIds.length).toBe(MAPPED_VALUE_UNITS.length);
    }
  });

  it("har evidenceIds som peker på faktisk importerte EvidenceItem", () => {
    const evidenceIds = new Set(matvaretabellenImport.evidence.map((e) => e.id));
    for (const ingredient of matvaretabellenImport.ingredients) {
      for (const id of ingredient.evidenceIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
  });

  it("utleder tetthet fra dl-porsjonen og gram-per-stykk kun ved entydig stk (ADR 0060)", () => {
    const byId = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
    // Tetthet fra dl-porsjon: melk 100 g/dl = 1,0; smør 90 g/dl = 0,9.
    expect(byId.get("ing-mvt-melk")?.densityGramPerMl).toBe(1);
    expect(byId.get("ing-mvt-smor")?.densityGramPerMl).toBe(0.9);
    // Entydig stk → gramPerPiece (løk 160 g, gulrot 80 g).
    expect(byId.get("ing-mvt-lok")?.gramPerPiece).toBe(160);
    expect(byId.get("ing-mvt-gulrot")?.gramPerPiece).toBe(80);
    // Tvetydig stk (hvitløk: hel 45 g vs fedd 3 g; smør 5 g vs 10 g) → INGEN gramPerPiece.
    expect(byId.get("ing-mvt-hvitlok")?.gramPerPiece).toBeUndefined();
    expect(byId.get("ing-mvt-smor")?.gramPerPiece).toBeUndefined();
  });
});

describe("Mapping til EvidenceItem", () => {
  const rowHashes = new Set(matvaretabellenTestSnapshot.rows.map((r) => r.snapshotHash));

  it("hvert bevis er gyldig og har korrekt næringskontrakt og kildemetadata", () => {
    for (const ev of matvaretabellenImport.evidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      // Næringstall bæres som ScoreDimension `health` (input til helseskår), per_100g.
      expect(ev.dimension).toBe(NUTRITION_SCORE_DIMENSION);
      expect(ev.dimension).toBe("health");
      expect(ev.valueBasis).toBe("per_100g");
      expect(ev.subjectType).toBe("ingredient");
      expect(MAPPED_VALUE_UNITS).toContain(ev.valueUnit);
      expect(typeof ev.value).toBe("number");
      expect(ev.value).toBeGreaterThanOrEqual(0);
      // Kildemetadata i tråd med SourceRecord for Matvaretabellen.
      expect(ev.source.sourceRecordId).toBe(MATVARETABELLEN_SOURCE_RECORD_ID);
      expect(ev.source.title).toBe("Matvaretabellen");
      expect(ev.source.sourceType).toBe("database");
      expect(ev.source.retrievalMethod).toBe("api");
      expect(ev.source.reliabilityTier).toBe("high");
      expect(ev.source.license).toBe(MATVARETABELLEN_LICENSE);
      expect(ev.source.snapshotHash).toBeDefined();
      expect(rowHashes.has(ev.source.snapshotHash ?? "")).toBe(true);
      expect(ev.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      // Høy, men ikke absolutt confidence.
      expect(ev.confidence).toBeGreaterThanOrEqual(0.8);
      expect(ev.confidence).toBeLessThan(1);
    }
  });

  it("dekker nøyaktig de ni tillatte domeneenhetene per ingrediens", () => {
    expect([...MAPPED_VALUE_UNITS].sort()).toEqual(ALLOWED_UNITS);
    for (const row of matvaretabellenImport.rows) {
      const units = row.evidence.map((e) => e.valueUnit).sort();
      expect(units).toEqual(ALLOWED_UNITS);
    }
  });

  it("bruker kun Matvaretabellen som kilde (ingen andre kilder smugles inn)", () => {
    const sourceRecordIds = new Set(matvaretabellenImport.evidence.map((e) => e.source.sourceRecordId));
    expect([...sourceRecordIds]).toEqual([MATVARETABELLEN_SOURCE_RECORD_ID]);
  });
});

describe("AttributeProvenance for importerte næringsverdier", () => {
  it("er gyldig og knytter hvert faktatall til sitt EvidenceItem", () => {
    const evidenceIds = new Set(matvaretabellenImport.evidence.map((e) => e.id));
    expect(matvaretabellenImport.attributeProvenance.length).toBe(matvaretabellenImport.evidence.length);
    for (const attr of matvaretabellenImport.attributeProvenance) {
      expect(() => AttributeProvenance.parse(attr)).not.toThrow();
      expect(attr.subjectType).toBe("ingredient");
      expect(attr.attribute.startsWith("nutrition.per100g.")).toBe(true);
      expect(attr.evidenceIds.length).toBe(1);
      for (const id of attr.evidenceIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
  });
});

describe("Kildegodkjenning (assessEvidenceSourceApproval)", () => {
  // Test-fixtures som speiler kilderegisteret. Den autoritative invarianten "kun Matvaretabellen er
  // approved blant reelle kilder" testes i packages/sources/src/sources.test.ts (der registeret bor).
  const matvareRecord = SourceRecord.parse({
    id: "src-matvaretabellen",
    title: "Matvaretabellen",
    sourceType: "database",
    url: "https://www.matvaretabellen.no/api/",
    license: MATVARETABELLEN_LICENSE,
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["api"],
    createdAt: TS,
    updatedAt: TS,
  });
  const candidateRecord = SourceRecord.parse({
    id: "src-annen-kandidat",
    title: "Annen kandidatkilde (test-fixture)",
    sourceType: "database",
    reliabilityTier: "medium",
    approvalStatus: "candidate",
    createdAt: TS,
    updatedAt: TS,
  });
  const sourceRecordsById = new Map([
    [matvareRecord.id, matvareRecord],
    [candidateRecord.id, candidateRecord],
  ]);

  it("alle importerte bevis passerer gaten for nutrition", () => {
    const result = assessEvidenceSourceApproval({
      evidence: matvaretabellenImport.evidence,
      sourceRecordsById,
      requiredDimension: "nutrition",
    });
    expect(result.publishable).toBe(true);
    expect(result.approvedCount).toBe(matvaretabellenImport.evidence.length);
    expect(result.unapproved).toHaveLength(0);
  });

  it("samme bevis passerer IKKE for feil dimensjon (environment)", () => {
    const result = assessEvidenceSourceApproval({
      evidence: matvaretabellenImport.evidence,
      sourceRecordsById,
      requiredDimension: "environment",
    });
    expect(result.publishable).toBe(false);
    expect(result.perEvidence.every((e) => e.reason === "dimension_not_allowed")).toBe(true);
  });

  it("bevis fra en ikke-godkjent (candidate) kilde passerer ikke gaten (negativ kontroll)", () => {
    const candidateEvidence = EvidenceItem.parse({
      id: "ev-neg-control",
      subjectType: "ingredient",
      subjectId: "ing-mvt-havregryn",
      claim: "negativ kontroll",
      dimension: "health",
      value: 1,
      valueUnit: "g_protein",
      valueBasis: "per_100g",
      source: {
        id: "srcm-neg",
        sourceType: "database",
        title: "Annen kandidatkilde (test-fixture)",
        retrievedAt: TS,
        sourceRecordId: "src-annen-kandidat",
      },
      confidence: 0.5,
      retrievedAt: TS,
    });
    const result = assessEvidenceSourceApproval({
      evidence: [candidateEvidence],
      sourceRecordsById,
      requiredDimension: "nutrition",
    });
    expect(result.publishable).toBe(false);
    expect(result.unapproved[0]?.reason).toBe("not_approved");
  });
});

describe("Integrasjon med næringsaggregatoren", () => {
  it("estimateRecipeNutrientsPerServing kan bruke importerte EvidenceItem", () => {
    const havregryn = matvaretabellenImport.ingredients.find((i) => i.id === "ing-mvt-havregryn");
    expect(havregryn).toBeDefined();
    if (havregryn === undefined) return;

    const recipe = Recipe.parse({
      id: "recipe-mvt-test",
      title: "Testgrøt",
      slug: "testgrot",
      servings: 1,
      ingredients: [
        {
          ingredientId: "ing-mvt-havregryn",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
          optional: false,
        },
      ],
      steps: ["Kok havregryn med vann."],
      source: { id: "srcm-test", sourceType: "manual_entry", title: "Testoppskrift", retrievedAt: TS },
      isExampleData: true,
      createdAt: TS,
      updatedAt: TS,
    });

    const ingredientsById = new Map([["ing-mvt-havregryn", havregryn]]);
    const evidenceByIngredientId = new Map([
      [
        "ing-mvt-havregryn",
        matvaretabellenImport.evidence.filter((e) => e.subjectId === "ing-mvt-havregryn"),
      ],
    ]);

    const result = estimateRecipeNutrientsPerServing({ recipe, ingredientsById, evidenceByIngredientId });

    // 100 g havregryn ved 1 porsjon ⇒ per-porsjon-verdiene = per-100g-verdiene.
    expect(result.complete).toBe(true);
    expect(result.energyPerServing.kcal?.amountPerServing).toBeCloseTo(369, 5);
    expect(result.energyPerServing.kJ?.amountPerServing).toBeCloseTo(1553.0725, 4);
    expect(result.nutrientsPerServing.g_protein?.gramsPerServing).toBeCloseTo(14.1, 5);
    expect(result.nutrientsPerServing.g_fiber?.gramsPerServing).toBeCloseTo(12, 5);
    expect(result.nutrientsPerServing.g_saturated_fat?.gramsPerServing).toBeCloseTo(1, 5);
    expect(result.nutrientsPerServing.g_sugar?.gramsPerServing).toBeCloseTo(1, 5);
    expect(result.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(0, 5);
    expect(result.nutrientsPerServing.g_fat?.gramsPerServing).toBeCloseTo(6.7, 5);
    expect(result.nutrientsPerServing.g_carbohydrate?.gramsPerServing).toBeCloseTo(57.2, 5);
  });
});

import { describe, expect, it } from "vitest";
import { AttributeProvenance, EvidenceItem, Ingredient, Recipe, SourceRecord } from "@etisk-mat/domain";
import { assessRecipePublishability, recipeLineCanonicalQuantityAttribute } from "./index";

const TS = "2026-06-01T00:00:00.000Z";

const SOURCE_META = (sourceRecordId?: string) => ({
  id: `src-meta-${sourceRecordId ?? "none"}`,
  sourceType: "database",
  title: "Kilde",
  retrievedAt: TS,
  ...(sourceRecordId !== undefined ? { sourceRecordId } : {}),
});

function ing(id: string, opts: { density?: number } = {}): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    ...(opts.density !== undefined ? { densityGramPerMl: opts.density } : {}),
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function line(opts: {
  id: string;
  displayUnit: "g" | "ml";
  canonicalUnit: "g" | "ml";
  canonicalQuantity: number;
}): Record<string, unknown> {
  return {
    ingredientId: opts.id,
    displayQuantity: opts.canonicalQuantity,
    displayUnit: opts.displayUnit,
    canonicalQuantity: opts.canonicalQuantity,
    canonicalUnit: opts.canonicalUnit,
    optional: false,
  };
}

function recipeOf(lines: Record<string, unknown>[]): Recipe {
  return Recipe.parse({
    id: "recipe-1",
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings: 2,
    ingredients: lines,
    steps: ["Bland alt."],
    source: { id: "src-1", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function ap(subjectType: "ingredient" | "recipe", subjectId: string, attribute: string, value?: number): AttributeProvenance {
  return AttributeProvenance.parse({
    id: `ap-${subjectId}-${attribute}`,
    subjectType,
    subjectId,
    attribute,
    ...(value !== undefined ? { value } : {}),
    evidenceIds: ["ev-x"],
    confidence: 0.8,
    createdAt: TS,
  });
}

function evidence(id: string, sourceRecordId?: string): EvidenceItem {
  return EvidenceItem.parse({
    id,
    claim: `claim ${id}`,
    source: SOURCE_META(sourceRecordId),
    confidence: 0.8,
    retrievedAt: TS,
  });
}

function approvedRecord(id: string): SourceRecord {
  return SourceRecord.parse({
    id,
    title: `Kilde ${id}`,
    sourceType: "database",
    license: "CC-BY-4.0",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    createdAt: TS,
    updatedAt: TS,
  });
}

function candidateRecord(id: string): SourceRecord {
  return SourceRecord.parse({ id, title: id, sourceType: "database", createdAt: TS, updatedAt: TS });
}

function run(args: {
  lines: Record<string, unknown>[];
  ingredients: Ingredient[];
  attributeProvenance: AttributeProvenance[];
  evidence: EvidenceItem[];
  records: SourceRecord[];
}) {
  return assessRecipePublishability({
    recipe: recipeOf(args.lines),
    ingredientsById: new Map(args.ingredients.map((i) => [i.id, i] as const)),
    attributeProvenance: args.attributeProvenance,
    evidence: args.evidence,
    sourceRecordsById: new Map(args.records.map((r) => [r.id, r] as const)),
    requiredDimension: "nutrition",
  });
}

describe("assessRecipePublishability", () => {
  it("publiserbar når masse-provenance og kildegodkjenning begge er det", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("ingredient", "a", "densityGramPerMl", 1.03)],
      evidence: [evidence("ev-1", "rec-1")],
      records: [approvedRecord("rec-1")],
    });
    expect(r.publishable).toBe(true);
    expect(r.massProvenance.publishable).toBe(true);
    expect(r.sourceApproval.publishable).toBe(true);
    expect(r.caveats.some((c) => c.includes("passert"))).toBe(true);
  });

  it("ikke publiserbar når masse-provenance mangler (selv om kilde er godkjent)", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [], // mangler densityGramPerMl-provenance
      evidence: [evidence("ev-1", "rec-1")],
      records: [approvedRecord("rec-1")],
    });
    expect(r.publishable).toBe(false);
    expect(r.massProvenance.publishable).toBe(false);
    expect(r.sourceApproval.publishable).toBe(true);
  });

  it("ikke publiserbar når kilden ikke er godkjent (selv om masse er dekket)", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "g", canonicalUnit: "g", canonicalQuantity: 100 })], // ingen massekrav
      ingredients: [ing("a")],
      attributeProvenance: [],
      evidence: [evidence("ev-1", "rec-1")],
      records: [candidateRecord("rec-1")],
    });
    expect(r.publishable).toBe(false);
    expect(r.massProvenance.publishable).toBe(true);
    expect(r.sourceApproval.publishable).toBe(false);
  });

  it("samler blokkeringer fra begge delene i caveats", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [], // masse blokkerer
      evidence: [evidence("ev-1")], // mangler sourceRecordId → kilde blokkerer
      records: [],
    });
    expect(r.publishable).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ikke passert"))).toBe(true);
    expect(r.caveats.some((c) => c.includes("masse-faktatall"))).toBe(true);
    expect(r.caveats.some((c) => c.toLowerCase().includes("kildegodkjenning"))).toBe(true);
  });

  it("attributt-konvensjon er tilgjengelig fra samme pakke", () => {
    expect(recipeLineCanonicalQuantityAttribute(0)).toBe("ingredients[0].canonicalQuantity");
  });
});

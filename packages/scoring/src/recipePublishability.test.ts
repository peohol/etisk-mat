import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  Recipe,
  SourceMetadata,
  SourceRecord,
} from "@etisk-mat/domain";
import { assessRecipePublishability } from "./index";

const TS = "2026-06-01T00:00:00.000Z";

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

/** AttributeProvenance for ingrediens "a". `sourceIds`/`evidenceIds` peker på masse-kildene. */
function ap(
  attribute: string,
  opts: { value?: number; sourceIds?: string[]; evidenceIds?: string[] } = {},
): AttributeProvenance {
  return AttributeProvenance.parse({
    id: `ap-${attribute}`,
    subjectType: "ingredient",
    subjectId: "a",
    attribute,
    ...(opts.value !== undefined ? { value: opts.value } : {}),
    evidenceIds: opts.evidenceIds ?? [],
    sourceIds: opts.sourceIds ?? [],
    confidence: 0.8,
    createdAt: TS,
  });
}

function evidence(id: string, sourceRecordId?: string): EvidenceItem {
  return EvidenceItem.parse({
    id,
    claim: `claim ${id}`,
    source: {
      id: `src-meta-${id}`,
      sourceType: "database",
      title: "Kilde",
      retrievedAt: TS,
      ...(sourceRecordId !== undefined ? { sourceRecordId } : {}),
    },
    confidence: 0.8,
    retrievedAt: TS,
  });
}

/** Et kilde-snapshot (SourceMetadata) som peker på en SourceRecord. `sourceIds` er slike snapshot-id-er. */
function sourceMeta(id: string, sourceRecordId?: string): SourceMetadata {
  return SourceMetadata.parse({
    id,
    sourceType: "database",
    title: `Snapshot ${id}`,
    retrievedAt: TS,
    ...(sourceRecordId !== undefined ? { sourceRecordId } : {}),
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

/** Godkjent kilde for `density`-dimensjonen (vekt↔volum-tetthet), jf. ADR 0082. */
function approvedDensityRecord(id: string): SourceRecord {
  return SourceRecord.parse({
    id,
    title: `Tetthetskilde ${id}`,
    sourceType: "database",
    license: "© FAO 2012 (faktatall)",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["density"],
    createdAt: TS,
    updatedAt: TS,
  });
}

function candidateRecord(id: string): SourceRecord {
  return SourceRecord.parse({
    id,
    title: id,
    sourceType: "database",
    createdAt: TS,
    updatedAt: TS,
  });
}

function run(args: {
  lines: Record<string, unknown>[];
  ingredients: Ingredient[];
  attributeProvenance: AttributeProvenance[];
  nutrientEvidence: EvidenceItem[];
  backingEvidence?: EvidenceItem[];
  snapshots?: SourceMetadata[];
  records: SourceRecord[];
  ethicsVetoes?: { ingredientId: string; vetoReasons: string[] }[];
}) {
  return assessRecipePublishability({
    recipe: recipeOf(args.lines),
    ingredientsById: new Map(args.ingredients.map((i) => [i.id, i] as const)),
    attributeProvenance: args.attributeProvenance,
    evidence: args.nutrientEvidence,
    evidenceById: new Map((args.backingEvidence ?? []).map((e) => [e.id, e] as const)),
    sourceMetadataById: new Map((args.snapshots ?? []).map((s) => [s.id, s] as const)),
    sourceRecordsById: new Map(args.records.map((r) => [r.id, r] as const)),
    requiredDimension: "nutrition",
    ethicsVetoes: args.ethicsVetoes,
  });
}

describe("assessRecipePublishability", () => {
  it("publiserbar når masse-kilde (via sourceIds) og nærings-kilde begge er godkjent", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, sourceIds: ["snap-mass"] })],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      snapshots: [sourceMeta("snap-mass", "rec-mass")],
      records: [approvedDensityRecord("rec-mass"), approvedRecord("rec-nut")],
    });
    expect(r.publishable).toBe(true);
    expect(r.massProvenance.publishable).toBe(true);
    expect(r.sourceApproval.publishable).toBe(true);
    expect(r.caveats.some((c) => c.includes("passert"))).toBe(true);
  });

  it("densityGramPerMl belagt med en approved kilde UTEN density-dimensjon er ikke dekkende (ADR 0082)", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, sourceIds: ["snap-mass"] })],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      snapshots: [sourceMeta("snap-mass", "rec-mass")],
      // rec-mass er approved + full, men kun for `nutrition` – ikke godkjent for `density`.
      records: [approvedRecord("rec-mass"), approvedRecord("rec-nut")],
    });
    expect(r.publishable).toBe(false);
    expect(r.massProvenance.publishable).toBe(false);
    expect(r.sourceApproval.publishable).toBe(true);
  });

  it("ikke publiserbar når masse-provenance finnes men kilden bak ikke er godkjent", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, sourceIds: ["snap-mass"] })],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      snapshots: [sourceMeta("snap-mass", "rec-mass")],
      records: [candidateRecord("rec-mass"), approvedRecord("rec-nut")], // masse-kilde kun kandidat
    });
    expect(r.publishable).toBe(false);
    expect(r.massProvenance.publishable).toBe(false);
    expect(r.sourceApproval.publishable).toBe(true);
  });

  it("sourceIds uten matchende snapshot er ikke dekkende (tolkes som snapshot-id, ikke record-id)", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, sourceIds: ["snap-x"] })],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      snapshots: [], // ingen snapshot for "snap-x" → kan ikke resolves
      records: [approvedRecord("rec-nut")],
    });
    expect(r.publishable).toBe(false);
    expect(r.massProvenance.publishable).toBe(false);
  });

  it("masse-kilde via evidenceIds → godkjent bevis-kilde gjør den dekkende", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, evidenceIds: ["ev-dens"] })],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      backingEvidence: [evidence("ev-dens", "rec-mass")],
      records: [approvedDensityRecord("rec-mass"), approvedRecord("rec-nut")],
    });
    expect(r.publishable).toBe(true);
  });

  it("masse-kilde via evidenceIds med kandidatkilde er ikke dekkende", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, evidenceIds: ["ev-dens"] })],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      backingEvidence: [evidence("ev-dens", "rec-mass")],
      records: [candidateRecord("rec-mass"), approvedRecord("rec-nut")],
    });
    expect(r.publishable).toBe(false);
    expect(r.massProvenance.publishable).toBe(false);
  });

  it("ingen massekrav (g-linje): publiserbar når nærings-kilden er godkjent", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "g", canonicalUnit: "g", canonicalQuantity: 100 })],
      ingredients: [ing("a")],
      attributeProvenance: [],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      records: [approvedRecord("rec-nut")],
    });
    expect(r.publishable).toBe(true);
    expect(r.massProvenance.publishable).toBe(true);
  });

  it("ikke publiserbar når nærings-kilden ikke er godkjent (selv om masse er ok)", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "g", canonicalUnit: "g", canonicalQuantity: 100 })],
      ingredients: [ing("a")],
      attributeProvenance: [],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      records: [candidateRecord("rec-nut")],
    });
    expect(r.publishable).toBe(false);
    expect(r.massProvenance.publishable).toBe(true);
    expect(r.sourceApproval.publishable).toBe(false);
  });

  it("samler blokkeringer fra både masse og kilde i caveats", () => {
    const r = run({
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, sourceIds: ["snap-mass"] })],
      nutrientEvidence: [evidence("ev-1")], // mangler sourceRecordId → kilde blokkerer
      snapshots: [sourceMeta("snap-mass", "rec-mass")],
      records: [candidateRecord("rec-mass")], // masse-kilde kandidat → masse blokkerer
    });
    expect(r.publishable).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ikke passert"))).toBe(true);
    expect(r.caveats.some((c) => c.includes("masse-faktatall"))).toBe(true);
    expect(r.caveats.some((c) => c.toLowerCase().includes("kildegodkjenning"))).toBe(true);
  });

  it("etisk veto blokkerer gaten selv når provenance og kilder er i orden (ADR 0035)", () => {
    const ok = {
      lines: [line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      ingredients: [ing("a", { density: 1.03 })],
      attributeProvenance: [ap("densityGramPerMl", { value: 1.03, sourceIds: ["snap-mass"] })],
      nutrientEvidence: [evidence("ev-1", "rec-nut")],
      snapshots: [sourceMeta("snap-mass", "rec-mass")],
      records: [approvedDensityRecord("rec-mass"), approvedRecord("rec-nut")],
    };
    const withVeto = run({
      ...ok,
      ethicsVetoes: [
        { ingredientId: "a", vetoReasons: ["God helse: 10/100 er under kritisk terskel (20)."] },
      ],
    });
    expect(withVeto.publishable).toBe(false);
    expect(withVeto.ethicsVetoes).toHaveLength(1);
    expect(withVeto.caveats.some((c) => c.includes("ETISK VETO"))).toBe(true);
    expect(withVeto.caveats.some((c) => c.includes("manuell vurdering"))).toBe(true);

    // Tomme veto-lister endrer ingenting (bakoverkompatibelt).
    const without = run({ ...ok, ethicsVetoes: [{ ingredientId: "a", vetoReasons: [] }] });
    expect(without.publishable).toBe(true);
    expect(without.ethicsVetoes).toHaveLength(0);
  });
});

import { describe, expect, it } from "vitest";
import { AttributeProvenance, EvidenceItem, Ingredient, ProvenanceRun } from "@etisk-mat/domain";
import {
  MATVARETABELLEN_IMPORT_RUN_ID,
  attachProvenanceRunToMatvaretabellenImport,
  buildMatvaretabellenImportProvenanceRun,
  computeImportOutputHash,
} from "./provenance";
import { matvaretabellenImport } from "./snapshot";

describe("buildMatvaretabellenImportProvenanceRun", () => {
  it("bygger en gyldig ProvenanceRun av generell type source_import, status succeeded", () => {
    const run = buildMatvaretabellenImportProvenanceRun();
    expect(() => ProvenanceRun.parse(run)).not.toThrow();
    expect(run.id).toBe(MATVARETABELLEN_IMPORT_RUN_ID);
    expect(run.runType).toBe("source_import");
    expect(run.status).toBe("succeeded");
    expect(run.createdBy).toBe("system");
  });

  it("har en deterministisk outputHash som matcher de produserte objektene", () => {
    const run = buildMatvaretabellenImportProvenanceRun();
    expect(run.outputHash).toBeDefined();
    expect(run.outputHash).toMatch(/^sha256:[0-9a-f]{64}$/);
    // Deterministisk: ny bygging gir samme hash, og helperen gir samme verdi.
    expect(buildMatvaretabellenImportProvenanceRun().outputHash).toBe(run.outputHash);
    expect(computeImportOutputHash(matvaretabellenImport)).toBe(run.outputHash);
    expect(run.inputHash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("peker til Matvaretabellen-konteksten via notes, uten forover-FK-er", () => {
    const run = buildMatvaretabellenImportProvenanceRun();
    expect(run.notes).toContain("src-matvaretabellen");
    expect(run.notes).toContain("Matvaretabellen");
    expect(run.notes).toContain(String(matvaretabellenImport.evidence.length));
    // evidenceIds/sourceIds er bevisst tomme: kjøringen skrives før bevis/snapshot, så populerte
    // forover-referanser ville gitt en FK-syklus. Koblingen bæres av provenanceRunId på entitetene.
    expect(run.evidenceIds).toEqual([]);
    expect(run.sourceIds).toEqual([]);
  });
});

describe("attachProvenanceRunToMatvaretabellenImport", () => {
  const runId = "run-test-123";

  it("returnerer nye objekter uten å mutere originalen", () => {
    const attached = attachProvenanceRunToMatvaretabellenImport(matvaretabellenImport, runId);
    // Originalen er urørt.
    for (const ingredient of matvaretabellenImport.ingredients) {
      expect(ingredient.provenanceRunId).toBeUndefined();
    }
    for (const evidence of matvaretabellenImport.evidence) {
      expect(evidence.provenanceRunId).toBeUndefined();
    }
    for (const attribute of matvaretabellenImport.attributeProvenance) {
      expect(attribute.provenanceRunId).toBeUndefined();
    }
    // Kopien har provenanceRunId satt på alle tre entitetstyper.
    expect(attached.ingredients.length).toBe(matvaretabellenImport.ingredients.length);
    for (const ingredient of attached.ingredients) expect(ingredient.provenanceRunId).toBe(runId);
    for (const evidence of attached.evidence) expect(evidence.provenanceRunId).toBe(runId);
    for (const attribute of attached.attributeProvenance)
      expect(attribute.provenanceRunId).toBe(runId);
  });

  it("gir objekter som fortsatt validerer mot domeneskjemaet", () => {
    const attached = attachProvenanceRunToMatvaretabellenImport(matvaretabellenImport, runId);
    for (const ingredient of attached.ingredients) {
      expect(() => Ingredient.parse(ingredient)).not.toThrow();
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.isExampleData).toBe(false);
    }
    for (const evidence of attached.evidence)
      expect(() => EvidenceItem.parse(evidence)).not.toThrow();
    for (const attribute of attached.attributeProvenance) {
      expect(() => AttributeProvenance.parse(attribute)).not.toThrow();
    }
  });
});

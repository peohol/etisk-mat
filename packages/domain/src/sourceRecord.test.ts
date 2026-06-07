import { describe, expect, it } from "vitest";
import { SourceMetadata, SourceRecord } from "./source";

const baseRecord = {
  id: "src-rec-1",
  title: "Eksempelkilde",
  sourceType: "database",
  createdAt: "2026-06-07T00:00:00.000Z",
  updatedAt: "2026-06-07T00:00:00.000Z",
};

describe("SourceRecord", () => {
  it("parser en gyldig kandidatkilde og fyller defaults", () => {
    const record = SourceRecord.parse(baseRecord);
    expect(record.approvalStatus).toBe("candidate");
    // Uten oppgitt lisens/bruk markeres bruk eksplisitt som ukjent (ikke avvist).
    expect(record.allowedUse).toBe("unknown");
    expect(record.reliabilityTier).toBe("unknown");
    expect(record.allowedForDimensions).toEqual([]);
    expect(record.retrievalMethodsAllowed).toEqual([]);
    expect(record.updateCadence).toBe("unknown");
  });

  it("avviser 'approved' uten lisens og allowedUse", () => {
    expect(() => SourceRecord.parse({ ...baseRecord, approvalStatus: "approved" })).toThrow();
  });

  it("godtar 'approved' med lisens, allowedUse og minst én dimensjon", () => {
    const record = SourceRecord.parse({
      ...baseRecord,
      approvalStatus: "approved",
      license: "CC-BY-4.0",
      allowedUse: "full",
      allowedForDimensions: ["nutrition"],
      retrievalMethodsAllowed: ["file_import"],
    });
    expect(record.approvalStatus).toBe("approved");
    expect(record.allowedForDimensions).toEqual(["nutrition"]);
  });

  it("tillater candidate/restricted/rejected uten lisens", () => {
    for (const approvalStatus of ["candidate", "restricted", "rejected"] as const) {
      expect(() => SourceRecord.parse({ ...baseRecord, approvalStatus })).not.toThrow();
    }
  });
});

describe("SourceMetadata.sourceRecordId", () => {
  it("kan referere til en SourceRecord", () => {
    const meta = SourceMetadata.parse({
      id: "src-1",
      sourceType: "database",
      title: "Snapshot",
      retrievedAt: "2026-06-07T00:00:00.000Z",
      sourceRecordId: "src-rec-1",
    });
    expect(meta.sourceRecordId).toBe("src-rec-1");
  });

  it("er fortsatt gyldig uten sourceRecordId (bakoverkompatibel)", () => {
    const meta = SourceMetadata.parse({
      id: "src-2",
      sourceType: "manual_entry",
      title: "Uten register",
      retrievedAt: "2026-06-07T00:00:00.000Z",
    });
    expect(meta.sourceRecordId).toBeUndefined();
  });
});

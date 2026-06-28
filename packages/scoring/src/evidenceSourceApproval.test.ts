import { describe, expect, it } from "vitest";
import {
  EvidenceItem,
  SourceRecord,
  type SourceAllowedUse,
  type SourceDimension,
} from "@etisk-mat/domain";
import { assessEvidenceSourceApproval } from "./index";

const TS = "2026-06-01T00:00:00.000Z";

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

function approvedRecord(
  id: string,
  opts: { allowedUse?: SourceAllowedUse; dims?: SourceDimension[] } = {},
): SourceRecord {
  return SourceRecord.parse({
    id,
    title: `Kilde ${id}`,
    sourceType: "database",
    license: "CC-BY-4.0",
    approvalStatus: "approved",
    allowedUse: opts.allowedUse ?? "full",
    allowedForDimensions: opts.dims ?? ["nutrition"],
    createdAt: TS,
    updatedAt: TS,
  });
}

function candidateRecord(id: string): SourceRecord {
  return SourceRecord.parse({
    id,
    title: `Kilde ${id}`,
    sourceType: "database",
    createdAt: TS,
    updatedAt: TS,
  });
}

function run(
  evidences: EvidenceItem[],
  records: SourceRecord[],
  dim: SourceDimension = "nutrition",
) {
  const sourceRecordsById = new Map(records.map((r) => [r.id, r] as const));
  return assessEvidenceSourceApproval({
    evidence: evidences,
    sourceRecordsById,
    requiredDimension: dim,
  });
}

describe("assessEvidenceSourceApproval", () => {
  it("godkjenner bevis fra en approved kilde (full, riktig dimensjon)", () => {
    const r = run([evidence("ev-1", "rec-1")], [approvedRecord("rec-1")]);
    expect(r.publishable).toBe(true);
    expect(r.approvedCount).toBe(1);
    expect(r.perEvidence[0]?.reason).toBe("approved");
  });

  it("manglende sourceRecordId gir missing_source_record_id", () => {
    const r = run([evidence("ev-1")], [approvedRecord("rec-1")]);
    expect(r.publishable).toBe(false);
    expect(r.perEvidence[0]?.reason).toBe("missing_source_record_id");
  });

  it("ukjent kilderegister-oppføring gir source_record_not_found", () => {
    const r = run([evidence("ev-1", "rec-x")], [approvedRecord("rec-1")]);
    expect(r.publishable).toBe(false);
    expect(r.perEvidence[0]?.reason).toBe("source_record_not_found");
  });

  it("kandidatkilde gir not_approved", () => {
    const r = run([evidence("ev-1", "rec-1")], [candidateRecord("rec-1")]);
    expect(r.publishable).toBe(false);
    expect(r.perEvidence[0]?.reason).toBe("not_approved");
  });

  it("approved men reference_only gir use_not_permitted", () => {
    const r = run(
      [evidence("ev-1", "rec-1")],
      [approvedRecord("rec-1", { allowedUse: "reference_only" })],
    );
    expect(r.publishable).toBe(false);
    expect(r.perEvidence[0]?.reason).toBe("use_not_permitted");
  });

  it("approved men feil dimensjon gir dimension_not_allowed", () => {
    const r = run(
      [evidence("ev-1", "rec-1")],
      [approvedRecord("rec-1", { dims: ["price"] })],
      "nutrition",
    );
    expect(r.publishable).toBe(false);
    expect(r.perEvidence[0]?.reason).toBe("dimension_not_allowed");
  });

  it("én ugodkjent blant flere gjør hele ikke publiserbar", () => {
    const r = run(
      [evidence("ev-1", "rec-1"), evidence("ev-2", "rec-2")],
      [approvedRecord("rec-1"), candidateRecord("rec-2")],
    );
    expect(r.total).toBe(2);
    expect(r.approvedCount).toBe(1);
    expect(r.unapproved).toHaveLength(1);
    expect(r.unapproved[0]?.evidenceId).toBe("ev-2");
    expect(r.publishable).toBe(false);
    expect(r.caveats.some((c) => c.includes("Ikke publiserbar"))).toBe(true);
  });

  it("tomt bevissett er vakuøst publiserbart (ingenting å publisere)", () => {
    const r = run([], [approvedRecord("rec-1")]);
    expect(r.total).toBe(0);
    expect(r.publishable).toBe(true);
  });
});

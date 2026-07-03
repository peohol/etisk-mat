import { describe, expect, it } from "vitest";
import {
  agentInstructionsFromResolutions,
  formatAgentInstructionLines,
  ReviewAgentInstruction,
} from "./reviewInstruction";
import type { ReviewIssue, ReviewResolution } from "./reviewIssue";

const NOW = "2026-07-03T10:00:00.000Z";

function resolution(overrides: Partial<ReviewResolution> & { issueId: string }): ReviewResolution {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    action: "requeue",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as ReviewResolution;
}

const issue: ReviewIssue = {
  id: "issue-cand-1-unused-equipment-bolle",
  kind: "unused_equipment",
  severity: "warning",
  status: "open",
  subjectType: "equipment",
  candidateId: "cand-1",
  equipmentName: "bolle",
  explanation: "Utstyret «bolle» står på utstyrslista, men brukes ikke i noe steg.",
  detectedAt: NOW,
};

describe("agentInstructionsFromResolutions (ADR 0160)", () => {
  it("bygger én beskjed per resolusjon med notes, med issue-etikett som kontekst", () => {
    const instructions = agentInstructionsFromResolutions(
      [
        resolution({ issueId: issue.id, notes: "Beskriv når bollen brukes i steg 2." }),
        resolution({ issueId: "issue-ukjent", action: "dismiss", notes: "Ikke et problem." }),
        resolution({ issueId: "issue-uten-notat" }),
      ],
      [issue],
    );
    expect(instructions).toHaveLength(2);
    expect(instructions[0]).toMatchObject({
      issueId: issue.id,
      action: "requeue",
      instruction: "Beskriv når bollen brukes i steg 2.",
      recordedAt: NOW,
    });
    // Kontekst = gate-etiketten når issuet finnes; utelatt for ukjente issues.
    expect(instructions[0]?.context).toContain("bolle");
    expect(instructions[1]?.context).toBeUndefined();
    for (const item of instructions) {
      expect(() => ReviewAgentInstruction.parse(item)).not.toThrow();
    }
  });

  it("hopper over resolusjoner med tomt/blankt notat", () => {
    const instructions = agentInstructionsFromResolutions(
      [resolution({ issueId: issue.id, notes: "   " })],
      [issue],
    );
    expect(instructions).toHaveLength(0);
  });
});

describe("formatAgentInstructionLines", () => {
  it("formaterer «kontekst: beskjed» og dedupliserer identiske linjer", () => {
    const base = {
      issueId: issue.id,
      action: "requeue" as const,
      instruction: "Bruk mindre salt.",
      recordedAt: NOW,
    };
    const lines = formatAgentInstructionLines([
      { ...base, context: "Ubrukt utstyr: «bolle»" },
      { ...base, context: "Ubrukt utstyr: «bolle»" },
      base,
    ]);
    expect(lines).toEqual(["Ubrukt utstyr: «bolle»: Bruk mindre salt.", "Bruk mindre salt."]);
  });
});

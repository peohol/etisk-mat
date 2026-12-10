import { describe, expect, it } from "vitest";
import { agentRejectionNotes, parseAgentRejectionNotes } from "./recipeAgentDecision";

describe("notatet fra agentkontrollen (ADR 0187)", () => {
  it("leser grunn, begrunnelse og kontroll tilbake", () => {
    const notes = agentRejectionNotes({
      reason: "duplicate",
      rationale: "Samme rett som Gazpacho.",
      review: "Sjekket mot publisert oppskrift.",
      duplicateOf: "recipe-gazpacho",
    });
    expect(parseAgentRejectionNotes(notes)).toEqual({
      reason: "Samme rett finnes allerede (samme som recipe-gazpacho)",
      rationale: "Samme rett som Gazpacho.",
      review: "Sjekket mot publisert oppskrift.",
    });
  });

  it("gir null for redaktørens egne notater", () => {
    expect(parseAgentRejectionNotes("For tynn.")).toBeNull();
    expect(parseAgentRejectionNotes(null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { AgentOutput, ProvenanceRun } from "./provenance";

const baseRun = {
  id: "run-1",
  runType: "recipe_standardization",
  createdBy: "agent",
  startedAt: "2026-06-07T00:00:00.000Z",
};

describe("ProvenanceRun", () => {
  it("parser en gyldig kjøring og fyller defaults", () => {
    const run = ProvenanceRun.parse({
      ...baseRun,
      status: "draft",
      promptVersion: { promptKey: "recipe-standardization", version: "0.1.0" },
      modelRef: { provider: "example", name: "example-model" },
      inputHash: "abc123",
    });
    expect(run.status).toBe("draft");
    expect(run.createdBy).toBe("agent");
    expect(run.steps).toEqual([]);
    expect(run.outputs).toEqual([]);
    expect(run.sourceIds).toEqual([]);
    expect(run.evidenceIds).toEqual([]);
    expect(run.errors).toEqual([]);
    expect(run.warnings).toEqual([]);
  });

  it("lar en failed kjøring ha errors", () => {
    const run = ProvenanceRun.parse({
      ...baseRun,
      status: "failed",
      completedAt: "2026-06-07T00:01:00.000Z",
      errors: ["Validering feilet", "Mangler kilde"],
      warnings: ["Lav confidence"],
    });
    expect(run.status).toBe("failed");
    expect(run.errors).toHaveLength(2);
    expect(run.warnings).toHaveLength(1);
  });

  it("krever outputHash for en succeeded kjøring", () => {
    expect(() =>
      ProvenanceRun.parse({
        ...baseRun,
        status: "succeeded",
        completedAt: "2026-06-07T00:01:00.000Z",
      }),
    ).toThrow();

    const ok = ProvenanceRun.parse({
      ...baseRun,
      status: "succeeded",
      completedAt: "2026-06-07T00:01:00.000Z",
      outputHash: "def456",
    });
    expect(ok.outputHash).toBe("def456");
  });

  it("godtar source_import som generell kildeimport-type", () => {
    const run = ProvenanceRun.parse({
      ...baseRun,
      runType: "source_import",
      status: "succeeded",
      completedAt: "2026-06-07T00:01:00.000Z",
      outputHash: "hash-123",
    });
    expect(run.runType).toBe("source_import");
  });

  it("godtar guided_step_generation som kjøringstype (veiledede steg)", () => {
    const run = ProvenanceRun.parse({
      ...baseRun,
      runType: "guided_step_generation",
      status: "succeeded",
      completedAt: "2026-06-07T00:01:00.000Z",
      outputHash: "hash-steps",
    });
    expect(run.runType).toBe("guided_step_generation");
  });

  it("kan inneholde delsteg (AgentStep) med validert output", () => {
    const run = ProvenanceRun.parse({
      ...baseRun,
      status: "succeeded",
      outputHash: "def456",
      steps: [
        {
          id: "step-1",
          stepType: "translation",
          status: "succeeded",
        },
        {
          id: "step-2",
          stepType: "validation",
          status: "succeeded",
          output: {
            schemaName: "Recipe",
            schemaVersion: "0.2.0",
            validated: true,
            outputHash: "def456",
            storedEntityIds: ["recipe-1"],
          },
        },
      ],
    });
    expect(run.steps).toHaveLength(2);
    expect(run.steps[0]?.stepType).toBe("translation");
    expect(run.steps[1]?.output?.storedEntityIds).toEqual(["recipe-1"]);
  });
});

describe("AgentOutput", () => {
  it("kan ikke markeres som lagret uten validering", () => {
    expect(() =>
      AgentOutput.parse({
        schemaName: "Recipe",
        schemaVersion: "0.2.0",
        validated: false,
        storedEntityIds: ["recipe-1"],
      }),
    ).toThrow();
  });

  it("godtar lagrede entiteter når output er validert", () => {
    const output = AgentOutput.parse({
      schemaName: "Recipe",
      schemaVersion: "0.2.0",
      validated: true,
      storedEntityIds: ["recipe-1"],
    });
    expect(output.validated).toBe(true);
    expect(output.storedEntityIds).toEqual(["recipe-1"]);
    // Defaults fylles inn.
    expect(output.validationErrors).toEqual([]);
  });
});

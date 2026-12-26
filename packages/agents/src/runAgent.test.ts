import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ProvenanceRun, RecipeStep } from "@etisk-mat/domain";
import { createStubModelClient } from "./stubModelClient";
import { runAgent } from "./runAgent";

const TS = "2026-06-09T00:00:00.000Z";
// Deterministisk klokke + id-er gjør kjøringene reproduserbare i tester.
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const Person = z.object({ name: z.string().min(1), age: z.number().int().nonnegative() });

const baseOptions = {
  runType: "ingredient_extraction" as const,
  promptVersion: { promptKey: "test-prompt", version: "1.0.0" },
  prompt: "Bygg et Person-objekt som JSON.",
  schema: Person,
  schemaName: "Person",
  schemaVersion: "1.0.0",
  now: fixedNow,
  createId: seqId,
};

describe("runAgent", () => {
  it("gyldig output → succeeded, outputHash satt, data returnert, og kjøringen validerer", async () => {
    const client = createStubModelClient(() => JSON.stringify({ name: "Kari", age: 39 }));
    const result = await runAgent({ ...baseOptions, client, confidence: 0.8 });

    expect(result.run.status).toBe("succeeded");
    expect(result.run.outputHash).toBeDefined();
    expect(result.run.createdBy).toBe("agent");
    expect(result.run.outputs[0]?.validated).toBe(true);
    expect(result.data).toEqual({ name: "Kari", age: 39 });
    // Dogfooding: kjøringen er allerede validert i runAgent, men vi bekrefter kontrakten her.
    expect(() => ProvenanceRun.parse(result.run)).not.toThrow();
  });

  it("skjema-ugyldig output → needs_review med validationErrors og ingen data", async () => {
    const client = createStubModelClient(() => JSON.stringify({ name: "", age: -3 }));
    const result = await runAgent({ ...baseOptions, client });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputHash).toBeUndefined();
    expect(result.run.outputs[0]?.validated).toBe(false);
    expect(result.run.outputs[0]?.validationErrors.length).toBeGreaterThan(0);
    expect(result.data).toBeUndefined();
  });

  it("ugyldig JSON → needs_review og forklarende valideringsfeil", async () => {
    const client = createStubModelClient(() => "dette er ikke JSON");
    const result = await runAgent({ ...baseOptions, client });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors[0]).toContain("JSON");
    expect(result.data).toBeUndefined();
  });

  it("modell/transport kaster → failed med feilmelding og ingen data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("tidsavbrudd mot leverandør");
    });
    const result = await runAgent({ ...baseOptions, client });

    expect(result.run.status).toBe("failed");
    expect(result.run.errors.join(" ")).toContain("tidsavbrudd");
    expect(result.run.outputs).toEqual([]);
    expect(result.data).toBeUndefined();
  });

  it("setter promptVersion, modelRef og inputHash for sporing", async () => {
    const client = createStubModelClient(() => ({
      text: JSON.stringify({ name: "Ola", age: 5 }),
      modelRef: { provider: "stub", name: "demo", version: "1" },
    }));
    const result = await runAgent({ ...baseOptions, client });

    expect(result.run.promptVersion?.promptKey).toBe("test-prompt");
    expect(result.run.modelRef?.provider).toBe("stub");
    expect(result.run.inputHash).toMatch(/^fnv1a-/);
  });

  it("komponerer med et ekte domeneskjema (RecipeStep[]) – frakoblet pipeline", async () => {
    const steps = [
      { id: "s-0", order: 0, kind: "prep", text: "Hakk løken fint." },
      { id: "s-1", order: 1, kind: "cook", text: "Stek løken i 3 minutter." },
    ];
    const client = createStubModelClient(() => JSON.stringify(steps));
    const result = await runAgent({
      runType: "guided_step_generation",
      stepType: "extraction",
      promptVersion: { promptKey: "guided-step-generation", version: "0.1.0" },
      prompt: "(prompt bygget av @etisk-mat/prompts i praksis)",
      schema: z.array(RecipeStep),
      schemaName: "RecipeStep[]",
      schemaVersion: "0.1.0",
      client,
      now: fixedNow,
      createId: seqId,
    });

    expect(result.run.status).toBe("succeeded");
    expect(result.data).toHaveLength(2);
    expect(result.data?.[0]?.kind).toBe("prep");
  });

  it("to kjøringer i samme millisekund får ulike id-er, så den ene loggen ikke overskriver den andre", async () => {
    const client = createStubModelClient(() => JSON.stringify({ name: "Kari", age: 39 }));
    const { createId: _fixedId, ...options } = baseOptions;
    const runs = await Promise.all([1, 2].map(() => runAgent({ ...options, client })));
    expect(new Set(runs.map(({ run }) => run.id)).size).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { generateExplanation } from "./generateExplanation";

const TS = "2026-06-09T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  subjectType: "ingredient" as const,
  subjectDescription: "Gulrot (grønnsak)",
  assessmentSummary:
    "Helse 78/100 (fiber, lav energitetthet). Kilde: Matvaretabellen. Confidence 0.7.",
};

describe("generateExplanation (frakoblet)", () => {
  it("gyldig forklaring → succeeded med begge tekster", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        subjectType: "ingredient",
        shortText: "Gulrot er et sunt og rimelig valg i hverdagen.",
        technicalText: "Helseskåren bygger på fiberinnhold per 100 g fra Matvaretabellen.",
        caveats: ["Skåren er foreløpig og bygger på et begrenset datagrunnlag."],
      }),
    );
    const result = await generateExplanation(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("explanation_generation");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("explanation-generation");
    expect(result.data?.shortText).toContain("Gulrot");
    expect(result.data?.caveats).toHaveLength(1);
  });

  it("manglende teknisk forklaring → needs_review", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({ subjectType: "ingredient", shortText: "Kort tekst." }),
    );
    const result = await generateExplanation(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.length).toBeGreaterThan(0);
    expect(result.data).toBeUndefined();
  });

  it("feil subjectType i svaret → needs_review (bundet til bestilt subjekt)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        subjectType: "recipe", // bestilt: ingredient
        shortText: "Kort tekst.",
        technicalText: "Teknisk tekst.",
      }),
    );
    const result = await generateExplanation(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await generateExplanation(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { runMonitorReview } from "./monitorReview";

const TS = "2026-06-09T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  subjectType: "ingredient" as const,
  subjectDescription: "Gulrot (grønnsak)",
  currentAssessmentSummary: "Helse 78/100 (Matvaretabellen, sist vurdert 2025-06).",
  newKnowledgeSummary: "Ingen nye nasjonale råd. Matvaretabellen uendret for gulrot.",
};

describe("runMonitorReview (frakoblet)", () => {
  it("ingen endringer → succeeded med shouldReview=false", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        subjectType: "ingredient",
        shouldReview: false,
        triggerReason: "Årlig kontroll – ingen vesentlige endringer i godkjente kilder.",
        likelyScoreImpact: "none",
        diffSummary: "Gjeldende vurdering samsvarer fortsatt med kildene.",
        recommendedNextStep: "Behold vurderingen; ny kontroll om 12 måneder.",
        confidence: 0.8,
      }),
    );
    const result = await runMonitorReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("evidence_review");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("monitor-review");
    expect(result.data?.shouldReview).toBe(false);
  });

  it("inkonsistent svar (ingen review, men impact) → needs_review", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        subjectType: "ingredient",
        shouldReview: false,
        triggerReason: "Årlig kontroll.",
        likelyScoreImpact: "high",
        diffSummary: "Store endringer.",
        recommendedNextStep: "Gjør noe.",
        confidence: 0.8,
      }),
    );
    const result = await runMonitorReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("feil subjectType i svaret → needs_review (bundet til bestilt subjekt)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        subjectType: "recipe", // bestilt: ingredient
        shouldReview: false,
        triggerReason: "Årlig kontroll.",
        likelyScoreImpact: "none",
        diffSummary: "Uendret.",
        recommendedNextStep: "Behold.",
        confidence: 0.8,
      }),
    );
    const result = await runMonitorReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await runMonitorReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

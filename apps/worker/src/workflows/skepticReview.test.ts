import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { runSkepticReview } from "./skepticReview";

const TS = "2026-06-09T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  subjectType: "ingredient" as const,
  subjectDescription: "Gulrot (grønnsak)",
  evidenceSummary: "Matvaretabellen: energi/fiber per 100 g. Confidence 0.7.",
};

describe("runSkepticReview (frakoblet)", () => {
  it("ren evidenspakke → succeeded med pass", async () => {
    const client = createStubModelClient(() => JSON.stringify({ status: "pass" }));
    const result = await runSkepticReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("evidence_review");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("skeptic-review");
    expect(result.data?.status).toBe("pass");
  });

  it("røde flagg → fail med publiseringsblokker", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        status: "fail",
        criticalFindings: [{ category: "kildevalg", detail: "Mangler primær norsk kilde." }],
        publishBlockers: ["Ingen godkjent kilde for helsepåstand."],
      }),
    );
    const result = await runSkepticReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("succeeded");
    expect(result.data?.status).toBe("fail");
    expect(result.data?.publishBlockers).toHaveLength(1);
  });

  it("inkonsistent svar (pass med publiseringsblokker) → needs_review", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({ status: "pass", publishBlockers: ["Uavklart lisens."] }),
    );
    const result = await runSkepticReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.length).toBeGreaterThan(0);
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await runSkepticReview(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

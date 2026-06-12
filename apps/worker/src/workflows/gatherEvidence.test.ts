import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { gatherEvidence } from "./gatherEvidence";

const TS = "2026-06-12T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  dimension: "health" as const,
  subjectId: "ing-rode-linser",
  subjectName: "røde linser",
  sources: [
    {
      sourceRecordId: "src-matvaretabellen",
      title: "Matvaretabellen",
      excerpt: "Linser, røde, tørre: protein 24 g per 100 g.",
    },
  ],
};

const validOutput = {
  dimension: "health",
  subjectType: "ingredient",
  subjectId: "ing-rode-linser",
  claims: [
    {
      claim: "Røde linser inneholder 24 g protein per 100 g.",
      value: 24,
      valueUnit: "g_protein",
      valueBasis: "per_100g",
      sourceRecordId: "src-matvaretabellen",
      confidence: 0.85,
    },
  ],
  coverageSummary: "Matvaretabellen ga belegg for protein.",
};

describe("gatherEvidence (frakoblet)", () => {
  it("gyldige kildebundne påstander → succeeded", async () => {
    const client = createStubModelClient(() => JSON.stringify(validOutput));
    const result = await gatherEvidence(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("evidence_review");
    expect(result.run.promptVersion?.promptKey).toBe("evidence-gathering");
    expect(result.run.status).toBe("succeeded");
    expect(result.data?.claims).toHaveLength(1);
  });

  it("feil dimensjon fra modellen → needs_review (dimensjonslås)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({ ...validOutput, dimension: "environment" }),
    );
    const result = await gatherEvidence(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.join(" ")).toContain("dimension");
  });

  it("påstand mot ukjent kilde → needs_review (kildelås)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        ...validOutput,
        claims: [{ ...validOutput.claims[0], sourceRecordId: "src-finnes-ikke" }],
      }),
    );
    const result = await gatherEvidence(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.join(" ")).toContain("sourceRecordId");
  });

  it("dyrevelferd bruker skåringsdimensjonen «welfare» og kan lykkes (Codex P1)", async () => {
    const welfareInput = {
      dimension: "welfare" as const,
      subjectId: "ing-oppdrettslaks",
      subjectName: "oppdrettslaks",
      sources: [
        {
          sourceRecordId: "src-fiskehelserapporten",
          title: "Fiskehelserapporten",
          excerpt: "Sjøfasedødelighet for laks var 15 % i 2025.",
        },
      ],
    };
    const client = createStubModelClient(() =>
      JSON.stringify({
        dimension: "welfare",
        subjectType: "ingredient",
        subjectId: "ing-oppdrettslaks",
        claims: [
          {
            claim: "Sjøfasedødelighet for oppdrettslaks var 15 % i 2025.",
            sourceRecordId: "src-fiskehelserapporten",
            confidence: 0.8,
          },
        ],
        coverageSummary: "Rapporten ga dødelighetsdata, ikke wq_*-nivåer.",
      }),
    );
    const result = await gatherEvidence(welfareInput, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("succeeded");
    expect(result.data?.dimension).toBe("welfare");
  });

  it("feil subjectId → needs_review (subjektlås)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({ ...validOutput, subjectId: "ing-annen" }),
    );
    const result = await gatherEvidence(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
  });
});

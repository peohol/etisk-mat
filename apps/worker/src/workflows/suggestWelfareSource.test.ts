import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { suggestWelfareSource } from "./suggestWelfareSource";

const TS = "2026-06-30T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  ingredientId: "ing-mvt-geitost",
  name: "Geitost",
  category: "meieri",
  description: "Brunost laget av geitemelk.",
};

/** Et gyldig svar: geitost → geit. */
function validResponse() {
  return {
    suggestion: {
      ingredientId: "ing-mvt-geitost",
      sourceAnimal: "geit",
      rationale: "Geitost er et geitemelkprodukt.",
      confidence: 0.85,
    },
    status: "needs_review",
  };
}

describe("suggestWelfareSource (frakoblet)", () => {
  it("gyldig svar → succeeded med klassifisering", async () => {
    const client = createStubModelClient(() => JSON.stringify(validResponse()));
    const result = await suggestWelfareSource(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("welfare_source_classification");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("welfare-source-classification");
    expect(result.data?.suggestion.sourceAnimal).toBe("geit");
  });

  it("«usikker» (sourceAnimal = null) er et gyldig svar → succeeded", async () => {
    const response = validResponse();
    response.suggestion.sourceAnimal = null as unknown as string;
    response.suggestion.rationale = "Ost uten oppgitt dyreslag.";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestWelfareSource(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("succeeded");
    expect(result.data?.suggestion.sourceAnimal).toBeNull();
  });

  it("oppdiktet/ikke-rubrikk-dekt dyr (kalkun) → needs_review (avvist av vokabularet)", async () => {
    const response = validResponse();
    response.suggestion.sourceAnimal = "kalkun";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestWelfareSource(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("forslag for FEIL ingrediens → needs_review (bundet til ingrediensen vi spør om)", async () => {
    const response = validResponse();
    response.suggestion.ingredientId = "ing-mvt-noe-annet";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestWelfareSource(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("status 'published' i svaret → needs_review (agent kan ikke publisere)", async () => {
    const response = validResponse();
    (response as { status: string }).status = "published";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestWelfareSource(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await suggestWelfareSource(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { suggestGapFill, type SuggestGapFillInput } from "./suggestGapFill";

const TS = "2026-07-01T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input: SuggestGapFillInput = {
  ingredientId: "ing-mvt-kremflote",
  ingredientName: "Kremfløte",
  dimension: "nutrition",
  category: "meieri",
  adminComment: "Varen heter «kremfløte» i Matvaretabellen.",
};

/** Et gyldig svar: velg søkenavnet «kremfløte». */
function validResponse() {
  return {
    suggestion: {
      ingredientId: "ing-mvt-kremflote",
      dimension: "nutrition",
      lookupKey: "kremfløte",
      rationale: "Admin peker på at varen heter kremfløte.",
      confidence: 0.8,
    },
    status: "needs_review",
  };
}

describe("suggestGapFill (frakoblet)", () => {
  it("gyldig svar → succeeded med oppslagsnøkkel", async () => {
    const client = createStubModelClient(() => JSON.stringify(validResponse()));
    const result = await suggestGapFill(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("gap_fill_suggestion");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("gap-fill-source-selection");
    expect(result.data?.suggestion.lookupKey).toBe("kremfløte");
  });

  it("«usikker» (lookupKey = null) er et gyldig svar → succeeded", async () => {
    const response = validResponse();
    response.suggestion.lookupKey = null as unknown as string;
    response.suggestion.rationale = "Hintet gir ingen entydig vare å slå opp.";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestGapFill(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("succeeded");
    expect(result.data?.suggestion.lookupKey).toBeNull();
  });

  it("forslag for FEIL ingrediens → needs_review (bundet til hullet)", async () => {
    const response = validResponse();
    response.suggestion.ingredientId = "ing-mvt-noe-annet";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestGapFill(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("forslag for FEIL dimensjon → needs_review (bundet til hullet)", async () => {
    const response = validResponse();
    response.suggestion.dimension = "price";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestGapFill(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("status 'published' i svaret → needs_review (agent kan ikke publisere)", async () => {
    const response = validResponse();
    (response as { status: string }).status = "published";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestGapFill(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await suggestGapFill(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

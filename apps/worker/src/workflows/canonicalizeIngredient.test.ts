import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { canonicalizeIngredient } from "./canonicalizeIngredient";

const TS = "2026-06-09T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  ingredientReference: "spring onion",
  candidates: [{ id: "ing-varlok", canonicalName: "Vårløk", aliases: ["scallion"] }],
};

describe("canonicalizeIngredient (frakoblet)", () => {
  it("trygg match → succeeded med match_existing-avgjørelse", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        decision: "match_existing",
        canonicalIngredientId: "ing-varlok",
        aliasesToAdd: ["spring onion"],
        mergeConfidence: 0.92,
        mergeReason: "Spring onion er et engelsk synonym for vårløk.",
      }),
    );
    const result = await canonicalizeIngredient(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("ingredient_extraction");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("ingredient-canonicalization");
    expect(result.data?.decision).toBe("match_existing");
    expect(result.data?.aliasesToAdd).toContain("spring onion");
  });

  it("aggressiv merge under terskel → needs_review (skjema avviser)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        decision: "match_existing",
        canonicalIngredientId: "ing-varlok",
        mergeConfidence: 0.4,
        mergeReason: "Usikker match.",
      }),
    );
    const result = await canonicalizeIngredient(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.length).toBeGreaterThan(0);
    expect(result.data).toBeUndefined();
  });

  it("strengere kaller-terskel håndheves på validering → needs_review", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({
        decision: "match_existing",
        canonicalIngredientId: "ing-varlok",
        mergeConfidence: 0.8, // over domeneterskel (0.7), under kaller-terskel (0.95)
        mergeReason: "Sannsynlig match, men ikke sikker nok for streng terskel.",
      }),
    );
    const result = await canonicalizeIngredient(
      { ...input, minMergeConfidence: 0.95 },
      client,
      { now: fixedNow, createId: seqId },
    );

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await canonicalizeIngredient(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

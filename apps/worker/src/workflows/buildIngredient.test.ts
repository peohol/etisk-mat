import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { buildIngredient } from "./buildIngredient";

const TS = "2026-06-09T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = { text: "60 g revet gulrot" };

/** En gyldig, normalisert Ingredient som «modellen» kan returnere. */
const validIngredient = {
  id: "ing-gulrot",
  canonicalName: "Gulrot",
  slug: "gulrot",
  category: "grønnsak",
  createdAt: TS,
  updatedAt: TS,
};

describe("buildIngredient (frakoblet)", () => {
  it("gyldig modell-output → succeeded med validert Ingredient", async () => {
    const client = createStubModelClient(() => JSON.stringify(validIngredient));
    const result = await buildIngredient(input, client, {
      confidence: 0.6,
      sourceIds: ["src-demo"],
      now: fixedNow,
      createId: seqId,
    });

    expect(result.run.runType).toBe("ingredient_extraction");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("ingredient-extraction");
    expect(result.data?.canonicalName).toBe("Gulrot");
  });

  it("ugyldig kategori → needs_review uten data", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({ ...validIngredient, category: "ikke_en_kategori" }),
    );
    const result = await buildIngredient(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.length).toBeGreaterThan(0);
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await buildIngredient(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { detectRecipeShapeReviewIssues } from "@etisk-mat/domain";
import { standardizeRecipe } from "./standardizeRecipe";

const TS = "2026-06-09T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  rawRecipeText: "2 egg, 60 g revet gulrot. Visp eggene og stek.",
  sourceDescription: "Eksempelkilde (manuell registrering).",
};

/** En gyldig, standardisert Recipe som «modellen» kan returnere. */
const validRecipe = {
  id: "recipe-demo",
  title: "Eggerøre med revet gulrot",
  slug: "eggerore-med-revet-gulrot",
  servings: 1,
  ingredients: [
    {
      ingredientId: "ing-egg",
      displayQuantity: 100,
      displayUnit: "g",
      canonicalQuantity: 100,
      canonicalUnit: "g",
    },
    {
      ingredientId: "ing-gulrot",
      displayQuantity: 60,
      displayUnit: "g",
      canonicalQuantity: 60,
      canonicalUnit: "g",
    },
  ],
  steps: ["Visp eggene lett sammen.", "Stek til ønsket konsistens."],
  source: {
    id: "src-demo",
    sourceType: "manual_entry",
    title: "Eksempelkilde",
    retrievedAt: TS,
  },
  createdAt: TS,
  updatedAt: TS,
};

describe("standardizeRecipe (frakoblet)", () => {
  it("modellen kan ikke godta sin egen mengdeløse linje (ADR 0184)", async () => {
    const withMarker = {
      ...validRecipe,
      ingredients: [
        ...validRecipe.ingredients,
        {
          ingredientId: "ing-salt",
          unspecifiedQuantity: true,
          unspecifiedAccepted: true,
          note: "etter smak",
        },
      ],
    };
    const client = createStubModelClient(() => JSON.stringify(withMarker));
    const result = await standardizeRecipe(input, client, { now: fixedNow, createId: seqId });
    const salt = result.data?.ingredients[2];
    expect(salt).toMatchObject({ ingredientId: "ing-salt", unspecifiedQuantity: true });
    expect(salt?.unspecifiedAccepted).toBeUndefined();
    expect(
      detectRecipeShapeReviewIssues("cand-1", result.data!.ingredients, TS).map(
        (issue) => issue.kind,
      ),
    ).toEqual(["ill_defined_quantity"]);
  });

  it("gyldig modell-output → succeeded med validert Recipe", async () => {
    const client = createStubModelClient(() => JSON.stringify(validRecipe));
    const result = await standardizeRecipe(input, client, {
      confidence: 0.7,
      sourceIds: ["src-demo"],
      now: fixedNow,
      createId: seqId,
    });

    expect(result.run.runType).toBe("recipe_standardization");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("recipe-standardization");
    expect(result.run.sourceIds).toEqual(["src-demo"]);
    expect(result.data?.title).toBe("Eggerøre med revet gulrot");
  });

  it("output uten kilde → needs_review (provenance er påkrevd)", async () => {
    const { source: _omit, ...withoutSource } = validRecipe;
    const client = createStubModelClient(() => JSON.stringify(withoutSource));
    const result = await standardizeRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.length).toBeGreaterThan(0);
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await standardizeRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

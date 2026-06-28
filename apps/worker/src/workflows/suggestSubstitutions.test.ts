import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { suggestSubstitutions } from "./suggestSubstitutions";

const TS = "2026-06-28T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  recipeTitle: "Eggerøre",
  ingredients: [
    {
      position: 0,
      ingredientId: "ing-smor",
      name: "Smør",
      displayQuantity: 20,
      displayUnit: "g",
      category: "meieri",
      note: "smeltet",
    },
    { position: 1, ingredientId: "ing-salt", name: "Salt", displayQuantity: 1, displayUnit: "ts" },
  ],
  availableIngredients: [
    { id: "ing-olivenolje", name: "Olivenolje", category: "olje" },
    { id: "ing-rapsolje", name: "Rapsolje", category: "olje" },
  ],
};

/** Et gyldig konvolutt-svar: ett forslag for smør-linja (→ olivenolje/rapsolje). */
function validResponse() {
  return {
    suggestions: [
      {
        recipeIngredientPosition: 0,
        alternatives: [
          { ingredientId: "ing-olivenolje", note: "gir litt mer smak" },
          { ingredientId: "ing-rapsolje" },
        ],
        rationale: "for en plantebasert variant",
        confidence: 0.6,
      },
    ],
    status: "needs_review",
  };
}

describe("suggestSubstitutions (frakoblet)", () => {
  it("gyldig svar → succeeded med forslag", async () => {
    const client = createStubModelClient(() => JSON.stringify(validResponse()));
    const result = await suggestSubstitutions(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.runType).toBe("substitution_suggestion");
    expect(result.run.status).toBe("succeeded");
    expect(result.run.promptVersion?.promptKey).toBe("substitution-suggestion");
    expect(result.data?.suggestions).toHaveLength(1);
    expect(result.data?.suggestions[0]?.alternatives).toHaveLength(2);
  });

  it("posisjonsreferanse utenfor området → needs_review (bundet til oppskriftens linjer)", async () => {
    const response = validResponse();
    response.suggestions[0]!.recipeIngredientPosition = 9; // bare 2 linjer finnes
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestSubstitutions(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("oppdiktet alternativ utenfor korpuset → needs_review (LLM-output er ikke til å stole på)", async () => {
    const response = validResponse();
    response.suggestions[0]!.alternatives = [{ ingredientId: "ing-finnes-ikke" }];
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestSubstitutions(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("«erstatt X med X» → needs_review (alternativ = linjens egen ingrediens)", async () => {
    const response = validResponse();
    response.suggestions[0]!.alternatives = [{ ingredientId: "ing-smor" }];
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestSubstitutions(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("status 'published' i svaret → needs_review (agent kan ikke publisere)", async () => {
    const response = validResponse();
    response.status = "published";
    const client = createStubModelClient(() => JSON.stringify(response));
    const result = await suggestSubstitutions(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await suggestSubstitutions(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});

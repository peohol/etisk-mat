import { describe, expect, it } from "vitest";
import { Recipe } from "./recipe";
import { applyStepDraft, StepDraft } from "./stepDraft";

const line = (ingredientId: string, extra: object = {}) => ({
  ingredientId,
  displayQuantity: 1,
  displayUnit: "stk",
  sourceLines: [`1 ${ingredientId}`],
  ...extra,
});

const recipe = Recipe.parse({
  id: "recipe-kaker",
  title: "Kaker",
  slug: "kaker",
  servings: 4,
  ingredients: [
    line("ing-lok", { note: "stor" }),
    line("ing-smor", {
      displayQuantity: 29,
      displayUnit: "g",
      canonicalQuantity: 29,
      canonicalUnit: "g",
      note: "anslått mengde; rikelig, til steking",
      sourceLines: ["Butter"],
    }),
    line("ing-egg", { section: "Deig" }),
    line("ing-egg", { section: "Saus" }),
  ],
  removedIngredientIds: ["ing-hvitlok", "ing-timian"],
  steps: ["Stek kakene i 5 minutter."],
  preparationSteps: ["Hakk løken."],
  cookingSteps: ["Stek kakene."],
  status: "draft",
  source: {
    id: "src-kaker",
    sourceType: "other",
    title: "Kaker",
    retrievedAt: "2026-12-29T00:00:00.000Z",
  },
  createdAt: "2026-12-29T00:00:00.000Z",
  updatedAt: "2026-12-29T00:00:00.000Z",
});

const NAMES: Record<string, string> = {
  "ing-lok": "Løk",
  "ing-smor": "Smør",
  "ing-egg": "Egg",
  "ing-hvitlok": "Hvitløk",
};

const apply = (draft: object) =>
  applyStepDraft(
    recipe,
    StepDraft.parse({ recipeId: recipe.id, steps: ["Finhakk løken."], ...draft }),
    {
      source:
        "* 1 [[Cookbook:Onion|onion]]\n* [[Cookbook:Garlic|garlic]] (optional)\n* 2 leeks\n# Drop the onions in boiling water for 20 seconds.",
      ingredientName: (id) => NAMES[id],
    },
  );

const problemsOf = (draft: object) => apply(draft).problems.join("\n");

describe("applyStepDraft", () => {
  it("bruker teksten ordrett, og lar resten av oppskriften stå", () => {
    const result = apply({ steps: ["Finhakk løken.", "Stek kakene til de er brune."] });
    expect(result).toEqual({
      problems: [],
      recipe: {
        ...recipe,
        steps: ["Finhakk løken.", "Stek kakene til de er brune."],
        preparationSteps: [],
        cookingSteps: [],
      },
    });
  });

  it("retter hvordan linjen omtales, og null fjerner feltet", () => {
    const result = apply({
      lines: [
        { ingredientId: "ing-lok", form: "finhakket", note: null },
        { ingredientId: "ing-egg", position: 3, condition: "kokt" },
      ],
    });
    expect("recipe" in result && result.recipe.ingredients).toMatchObject([
      { form: "finhakket" },
      {},
      {},
      { condition: "kokt", section: "Saus" },
    ]);
    expect("recipe" in result && result.recipe.ingredients[0]).not.toHaveProperty("note");
  });

  it("beholder merket for et beregningsanslag når notatet rettes", () => {
    const noteAfter = (note: string | null) => {
      const result = apply({ lines: [{ ingredientId: "ing-smor", note }] });
      return "recipe" in result ? result.recipe.ingredients[1]!.note : result.problems;
    };
    expect(noteAfter("til steking")).toBe("anslått mengde; til steking");
    expect(noteAfter("anslått mengde; til steking")).toBe("anslått mengde; til steking");
    expect(noteAfter(null)).toBe("anslått mengde");
  });

  it("setter inn igjen en valgfri ingrediens uten mengde", () => {
    const result = apply({
      restore: [
        { ingredientId: "ing-hvitlok", sourceLine: "[[Cookbook:Garlic|garlic]] (optional)" },
      ],
    });
    expect("recipe" in result && result.recipe.ingredients.at(-1)).toEqual({
      ingredientId: "ing-hvitlok",
      unspecifiedQuantity: true,
      unspecifiedAccepted: true,
      optional: true,
      sourceLines: ["garlic (optional)"],
    });
    expect("recipe" in result && result.recipe.removedIngredientIds).toEqual(["ing-timian"]);
  });

  it("sier fra om en linje som ikke finnes, eller som må pekes ut", () => {
    expect(problemsOf({ lines: [{ ingredientId: "ing-mel", form: "siktet" }] })).toContain(
      "ing-mel står ikke på noen linje",
    );
    expect(problemsOf({ lines: [{ ingredientId: "ing-egg", form: "pisket" }] })).toContain(
      "linje 2 og 3. Oppgi position",
    );
  });

  it("godtar en tid som står i kilden, også når uthentingen ikke har den", () => {
    expect(apply({ steps: ["Legg løken i kokende vann i 20 sekunder."] }).problems).toEqual([]);
  });

  it("summerer ikke samme steg i kilden og i uttrekket av den", () => {
    const withSource = (source: string, extractedTexts: string[]) =>
      applyStepDraft(
        recipe,
        StepDraft.parse({ recipeId: recipe.id, steps: ["Det trenger 20 minutter til sammen."] }),
        { source, extractedTexts, ingredientName: (id) => NAMES[id] },
      ).problems;
    expect(withSource("Simmer for 10 minutes.", ["La det småkoke i 10 minutter."])).toHaveLength(1);
    expect(withSource("Simmer for 12 minutes. Add salt. Simmer for 8 minutes.", [])).toEqual([]);
  });

  it("avviser tall, tider og grader som ikke står i kilden", () => {
    expect(problemsOf({ steps: ["Stek kakene i 8 minutter ved 180 °C."] })).toMatch(
      /8 minutter[^]*180 °C/u,
    );
    expect(problemsOf({ lines: [{ ingredientId: "ing-lok", note: "200 g" }] })).toContain("200 g");
  });

  it("avviser mat omtalt som beholder", () => {
    expect(problemsOf({ steps: ["Ha løkbollen i farsen."] })).toContain("løkbollen");
  });

  it("avviser en ingrediens kilden ikke har, har med mengde eller ikke kaller valgfri", () => {
    const restore = (sourceLine: string, ingredientId = "ing-hvitlok", section?: string) =>
      problemsOf({ restore: [{ ingredientId, sourceLine, ...(section ? { section } : {}) }] });
    expect(restore("thyme (optional)")).toContain("står ikke i kilden");
    expect(restore("2 leeks")).toMatch(/ikke at den er valgfri[^]*oppgir en mengde/u);
    expect(restore("garlic (optional)", "ing-ukjent")).toContain("finnes ikke");
    expect(restore("garlic (optional)", "ing-lok")).toContain("står alt");
    expect(restore("garlic (optional)", "ing-hvitlok", "Pynt")).toContain("ikke delen «Pynt»");
  });

  it("gjør ikke en linje valgfri når kilden ikke gjør det", () => {
    expect(problemsOf({ lines: [{ ingredientId: "ing-lok", optional: true }] })).toContain(
      "kilden sier ikke at den er valgfri",
    );
  });
});

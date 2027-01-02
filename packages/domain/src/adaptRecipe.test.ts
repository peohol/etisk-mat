import { describe, expect, it } from "vitest";
import { adaptExtract, adaptRecipe, isAdaptationApplied, isAdaptedVersion } from "./adaptRecipe";
import { measuredFormOf } from "./cookedForm";
import { ExtractedRecipe } from "./extractedRecipe";
import { Recipe } from "./recipe";
import { adaptationText, describeAdaptation, RecipeAdaptation } from "./recipeAdaptation";

const LINES = ["2 slices of American cheese", "10 oz cooked bacon", "1 tbsp butter", "3 eggs"];
const URL = "https://en.wikibooks.org/wiki/Cookbook:Omelet";

const extract = ExtractedRecipe.parse({
  title: "Bacon Cheese Omelet",
  language: "en",
  ingredientLines: LINES,
  steps: ["Fry the eggs."],
  sourceUrl: URL,
});

const recipe = Recipe.parse({
  id: "recipe-omelett",
  title: "Omelett med bacon",
  slug: "omelett-med-bacon",
  description: "Omelett med bacon og ost.",
  servings: 2,
  ingredients: [
    {
      ingredientId: "ing-smelteost",
      displayQuantity: 2,
      displayUnit: "stk",
      sourceLines: [LINES[0]],
    },
    {
      ingredientId: "ing-bacon",
      displayQuantity: 280,
      displayUnit: "g",
      canonicalQuantity: 280,
      canonicalUnit: "g",
      sourceLines: [LINES[1]],
    },
    {
      ingredientId: "ing-smor",
      displayQuantity: 1,
      displayUnit: "ss",
      canonicalQuantity: 15,
      canonicalUnit: "ml",
      coating: { role: "flour" },
      sourceLines: [LINES[2]],
    },
    { ingredientId: "ing-egg", displayQuantity: 3, displayUnit: "stk", sourceLines: [LINES[3]] },
    {
      ingredientId: "ing-vann",
      displayQuantity: 1,
      displayUnit: "ss",
      canonicalQuantity: 15,
      canonicalUnit: "ml",
      note: "fra stegene",
    },
  ],
  steps: ["Vask hendene, og stek baconet.", "Stek eggene i 1 ss smør."],
  status: "draft",
  source: {
    id: "src-omelett",
    sourceType: "other",
    title: "Omelet",
    url: URL,
    retrievedAt: "2026-12-29T00:00:00.000Z",
  },
  createdAt: "2026-12-29T00:00:00.000Z",
  updatedAt: "2026-12-29T00:00:00.000Z",
});

const CHEESE = {
  sourceLines: [LINES[0]],
  lines: [{ ingredientId: "ing-gulost", name: "gulost", quantity: 40, unit: "g", form: "revet" }],
  reason: "Amerikansk smelteost er lite vanlig i Norge.",
};
const NO_BACON = { sourceLines: [LINES[1]], reason: "Dette er en omelett uten kjøtt." };
const SALT = {
  lines: [{ ingredientId: "ing-salt", name: "salt", note: "etter smak" }],
  reason: "Uten bacon mangler retten salt.",
};
const FULL = {
  sourceUrl: URL,
  title: { text: "Osteomelett", reason: "Retten har ikke bacon." },
  description: "Enkel omelett med gulost.",
  changes: [CHEESE, NO_BACON, SALT],
  steps: ["Vask hendene, og visp eggene.", "Stek eggene i smøret."],
};
const adaptation = (fields: object = {}) => RecipeAdaptation.parse({ ...FULL, ...fields });
const OPTIONS = {
  sourceTitle: "Cookbook:Bacon Cheese Omelet",
  sourceLines: LINES,
  isFinished: true,
};

const adapt = (fields: object = {}, from = recipe) => {
  const result = adaptRecipe(from, adaptation(fields), OPTIONS);
  return "problems" in result
    ? { problems: result.problems.join(" ") }
    : Recipe.parse(result.recipe);
};
const ok = (result: ReturnType<typeof adapt>): Recipe => {
  if ("problems" in result) throw new Error(result.problems);
  return result;
};
const idsOf = ({ ingredients }: Recipe) => ingredients.map(({ ingredientId }) => ingredientId);

describe("adaptExtract", () => {
  it("bytter, tar ut og legger til linjer, så kildekontrollen følger den tilpassede retten", () => {
    expect(adaptExtract(extract, adaptation())).toEqual({
      extract: {
        ...extract,
        title: "Osteomelett",
        ingredientLines: ["40 g gulost, revet", LINES[2], LINES[3], "salt, etter smak"],
        steps: FULL.steps,
      },
    });
  });

  it("stopper når linjen ikke står i kilden", () => {
    const result = adaptExtract(
      extract,
      adaptation({ changes: [{ ...CHEESE, sourceLines: ["2 slices cheddar"] }] }),
    );
    expect(result).toMatchObject({
      problems: [expect.stringContaining("«2 slices cheddar» står ikke i kildens")],
    });
  });
});

describe("adaptRecipe", () => {
  it("gjør den tilpassede retten til oppskriften alt regnes av", () => {
    const adapted = ok(adapt());
    expect(idsOf(adapted)).toEqual(["ing-gulost", "ing-smor", "ing-egg", "ing-vann", "ing-salt"]);
    expect(adapted.ingredients[0]).toMatchObject({
      canonicalQuantity: 40,
      canonicalUnit: "g",
      sourceLines: ["40 g gulost, revet"],
      confirmedIngredientId: "ing-gulost",
    });
    expect(adapted).toMatchObject({
      title: "Osteomelett",
      description: "Enkel omelett med gulost.",
      steps: FULL.steps,
      adaptation: { sourceTitle: "Bacon Cheese Omelet" },
    });
    expect(isAdaptationApplied(adapted, adaptation())).toBe(true);
    expect(isAdaptedVersion(adapted, adapted.adaptation!)).toBe(true);
    expect(isAdaptedVersion(recipe, adapted.adaptation!)).toBe(false);
  });

  it("merker ikke den gamle versjonen når bare navnet eller en linje uten kildelinje er endret", () => {
    const water = { ingredientId: "ing-vann", name: "vann", note: "fra stegene" };
    const noWater = { ownLines: [water], reason: "Omeletten trenger ikke vann." };
    for (const fields of [{ changes: [] }, { title: undefined, changes: [noWater] }]) {
      const adapted = ok(adapt(fields));
      expect(isAdaptedVersion(adapted, adapted.adaptation!)).toBe(true);
      expect(isAdaptedVersion(recipe, adapted.adaptation!)).toBe(false);
    }
  });

  it("lar ikke en linje om den samme varen miste tilstanden, og tar med hvordan den er målt", () => {
    const rice = Recipe.parse({
      ...recipe,
      ingredients: [
        ...recipe.ingredients.slice(0, 2),
        {
          ingredientId: "ing-ris",
          displayQuantity: 474,
          displayUnit: "ml",
          canonicalQuantity: 474,
          canonicalUnit: "ml",
          condition: "kokt",
          sourceLines: [LINES[2]],
        },
      ],
    });
    const change = (fields: object) => ({
      sourceLines: [LINES[2]],
      lines: [{ ingredientId: "ing-ris", name: "ris", quantity: 400, unit: "ml", ...fields }],
      reason: "Det ble mye ris til to personer.",
    });
    expect(adapt({ changes: [change({})] }, rice)).toMatchObject({
      problems: expect.stringContaining("mangler condition. Linjen hadde «kokt»"),
    });
    const changes = [change({ condition: "kokt", measuredAs: "cooked" })];
    expect(measuredFormOf(ok(adapt({ changes }, rice)).ingredients[2]!)).toBe("cooked");
  });

  it("kan rettes og legges inn på nytt uten å miste eller doble linjer", () => {
    const more = { ...CHEESE, lines: [{ ...CHEESE.lines[0], quantity: 50 }] };
    const first = ok(adapt());
    const again = ok(adapt({ changes: [more, NO_BACON, SALT] }, first));
    expect(idsOf(again)).toEqual(idsOf(first));
    expect(again.ingredients[0]).toMatchObject({ displayQuantity: 50 });
    // Et tillegg som er tatt ut av fila, går ut av retten.
    expect(idsOf(ok(adapt({ changes: [more, NO_BACON] }, first)))).not.toContain("ing-salt");
    // En linje som er tatt ut, kan ikke komme tilbake uten kilden.
    expect(adapt({ changes: [CHEESE, SALT] }, first)).toMatchObject({
      problems: expect.stringContaining("leses på nytt fra kilden"),
    });
  });

  it("tar ut en linje som ikke har kildelinje", () => {
    const water = { ingredientId: "ing-vann", name: "vann", note: "fra stegene" };
    const change = { ownLines: [water], reason: "Omeletten trenger ikke vann." };
    const first = ok(adapt({ changes: [CHEESE, NO_BACON, change] }));
    expect(idsOf(first)).not.toContain("ing-vann");
    expect(ok(adapt({ changes: [CHEESE, NO_BACON, change, SALT] }, first))).toBeTruthy();
    expect(
      adapt({ changes: [{ ...change, ownLines: [{ ...water, note: "varmt" }] }] }),
    ).toMatchObject({ problems: expect.stringContaining("ingen linje uten kildelinje") });
  });

  it("beholder det som er avgjort om den samme varen når bare mengden endres", () => {
    const butter = {
      sourceLines: [LINES[2]],
      lines: [{ ingredientId: "ing-smor", name: "smør", quantity: 2, unit: "ss" }],
      reason: "En skje er for lite til så mange egg.",
    };
    const fields = { title: undefined, description: undefined, changes: [butter] };
    const adapted = ok(adapt(fields));
    expect(adapted.ingredients[2]).toMatchObject({
      coating: { role: "flour" },
      canonicalQuantity: 30,
    });
    expect(adapted.description).toBe(recipe.description);
    // Uten nye steg ville stegene fortsatt sagt den gamle mengden.
    expect(adapt({ ...fields, steps: undefined })).toMatchObject({
      problems: "Stegene sier «1 ss», og den mengden endres. Skriv dem i steps.",
    });
  });

  it("krever steg og beskrivelse når en ferdig oppskrift får andre varer", () => {
    expect(adapt({ steps: undefined, description: undefined })).toMatchObject({
      problems: expect.stringMatching(/i steps\..*i description/su),
    });
  });

  it("stopper når et råd om trygg mat blir borte, også når det bare står i stegene leseren ser", () => {
    const shown = Recipe.parse({
      ...recipe,
      steps: ["Stek eggene."],
      structuredSteps: [
        { id: "stek", order: 0, kind: "cook", text: "Stek baconet. Vask hendene etterpå." },
      ],
    });
    const steps = ["Visp og stek eggene."];
    expect(adapt({ steps }, shown)).toMatchObject({
      problems: expect.stringContaining("å vaske hendene"),
    });
    const reason = "Retten har ikke lenger rått kjøtt.";
    // En grunn til en ny temperatur er ikke en grunn til å ta ut rådet.
    expect(adapt({ steps, stepsReason: reason }, shown)).toHaveProperty("problems");
    expect(ok(adapt({ steps, safetyReason: reason }, shown)).steps).toEqual(steps);
  });

  it("stopper når linjen også bygger på en annen kildelinje", () => {
    const merged = Recipe.parse({
      ...recipe,
      ingredients: recipe.ingredients.map((line, index) =>
        index === 0 ? { ...line, sourceLines: [LINES[0], LINES[3]] } : line,
      ),
    });
    expect(adapt({}, merged)).toMatchObject({
      problems: expect.stringContaining("Linjen bygger også på «3 eggs»"),
    });
  });
});

describe("RecipeAdaptation", () => {
  it("avviser halve mengder, linjer uten mengde og note, og tomme tilpasninger", () => {
    const line = (fields: object) => ({
      ...FULL,
      changes: [{ ...SALT, lines: [{ ingredientId: "ing-salt", name: "salt", ...fields }] }],
    });
    for (const wrong of [
      line({ quantity: 1 }),
      line({}),
      line({ quantity: 380, unit: "g", note: "1 boks, uten væsken" }),
      { sourceUrl: URL },
      { ...FULL, changes: [{ ...NO_BACON, reason: "Nei" }] },
    ])
      expect(RecipeAdaptation.safeParse(wrong).success).toBe(false);
  });

  it("forteller leseren hva kilden har, hva vi bruker og hvorfor", () => {
    expect(describeAdaptation(ok(adapt()).adaptation!).map(({ text }) => text)).toEqual([
      "Kilden kaller retten «Bacon Cheese Omelet». Retten har ikke bacon.",
      "«2 slices of American cheese» er byttet med 40 g gulost, revet. Amerikansk smelteost er lite vanlig i Norge.",
      "Tatt ut: «10 oz cooked bacon». Dette er en omelett uten kjøtt.",
      "Lagt til: salt, etter smak. Uten bacon mangler retten salt.",
    ]);
    expect(adaptationText(adaptation())).toContain("40 g gulost, revet");
  });
});

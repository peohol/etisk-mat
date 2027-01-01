import { describe, expect, it } from "vitest";
import {
  lineEdibleWeight,
  lineWeightIncludesLiquid,
  needsEdibleWeightDecision,
} from "./edibleWeight";
import { withLiquidFromSteps } from "./liquidInSteps";
import { Recipe, RecipeIngredient, withoutModelDecisions } from "./recipe";

/** Linje med kildelinje og navnet på ingrediensen. */
type Line = [source: string, name: string, extra?: object];
const TS = "2027-01-01T12:00:00Z";

function recipeOf(lines: readonly Line[], steps: readonly string[] = ["Server."]): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Test",
    slug: "test",
    servings: 4,
    categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["gryterett"] },
    ingredients: lines.map(([source, name, extra]) =>
      RecipeIngredient.parse({
        ingredientId: name,
        displayQuantity: 420,
        displayUnit: "g",
        canonicalQuantity: 420,
        canonicalUnit: "g",
        optional: false,
        sourceLines: [source],
        ...extra,
      }),
    ),
    steps,
    source: { id: "s", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  });
}

/** Navnene på linjene der vekten er med væsken. */
const withLiquid = (
  lines: readonly Line[],
  sourceSteps: readonly string[],
  ownSteps?: readonly string[],
): string[] =>
  withLiquidFromSteps(recipeOf(lines, ownSteps), sourceSteps, (id) => id)
    .ingredients.filter(lineWeightIncludesLiquid)
    .map(({ ingredientId }) => ingredientId);

const KIDNEY: Line = ["2 cans (30 oz) red kidney beans", "Kidneybønner, røde"];
const BLACK: Line = ["1 can (15 oz) black beans", "Svarte bønner"];
const NAVY: Line = ["1 can (15 oz) navy beans", "Hvite bønner"];
const PASTE: Line = ["1 can (6 oz) tomato paste", "Tomatpuré"];
const TOMATOES: Line = ["1 can (15 oz) diced tomatoes", "Hermetiske tomater"];
const COCONUT: Line = ["1 can (14 oz) coconut milk", "Kokosmelk"];
const CHICKPEAS: Line = ["1 can (15 oz) chickpeas", "Kikerter"];
const CORN: Line = ["1 can (15 oz) sweet corn", "Mais"];
const PASTA: Line = ["1 lb pasta", "Pasta"];

describe("væsken helles av i fremgangsmåten (#1078)", () => {
  const BEANS = [KIDNEY, BLACK, NAVY].map(([, name]) => name);

  it("bønnene i den veganske chilien, men ikke tomatpureen", () => {
    const lines = [KIDNEY, BLACK, NAVY, PASTE];
    const source = "Rinse the beans well and add them to the simmering vegetables.";
    expect(withLiquid(lines, [source])).toEqual(BEANS);
    const own = "Hell bort væsken fra bønnene og maisen, og skyll bønnene godt.";
    expect(withLiquid(lines, [], [own])).toEqual(BEANS);
  });

  it("vekten er ukjent, og spørsmålet stilles, til andelen er avgjort", () => {
    const marked = withLiquidFromSteps(recipeOf([BLACK]), ["Rinse the beans."], (id) => id);
    const [line] = marked.ingredients;
    const beans = { canonicalName: "Svarte bønner", category: "belgfrukt" as const };
    expect(lineEdibleWeight(line!, { edibleFraction: 1 })).toEqual({ basis: "gross" });
    expect(needsEdibleWeightDecision(line!, beans)).toBe(true);
    const decided = { ...line!, edibleWeight: { fraction: 0.61, productEan: "7035620045745" } };
    expect(needsEdibleWeightDecision(decided, beans)).toBe(false);
  });

  it.each([
    "Drain the chickpeas.",
    "Drain and rinse the chickpeas, then add the tomatoes.",
    "Add the tomatoes and drained chickpeas.",
    "Stir in the drained chickpeas and tomatoes.",
    "Put the chickpeas in a colander and rinse them.",
    "Open the chickpeas. Drain and rinse well.",
    "Drain and add the chickpeas.",
    "Drain the cans.",
    "La kikertene renne av i et dørslag.",
    "Kikertene skylles godt.",
    "Hell av væsken fra kikertene.",
    "Hell laken av boksene.",
    "Rinse the chickpeas in cold water.",
    "Pour the chickpeas into a colander and rinse under cold water.",
    "Hell kikertene i et dørslag og skyll dem i kaldt vann.",
  ])("kikertene, men ikke tomatene: %s", (step) => {
    expect(withLiquid([CHICKPEAS, TOMATOES], [step])).toEqual(["Kikerter"]);
  });

  it("gjelder alle varene som nevnes sammen", () => {
    const step = "Skyll kikertene, maisen og bønnene, og ha dem i gryten.";
    expect(withLiquid([CHICKPEAS, CORN, BLACK], [step])).toEqual([
      "Kikerter",
      "Mais",
      "Svarte bønner",
    ]);
  });

  it.each([
    "Add the chickpeas with their liquid.",
    "Do not drain the chickpeas.",
    "Don't rinse the chickpeas.",
    "Tilsett kikertene uten å helle av væsken.",
    "Cook the pasta, drain, and add the chickpeas.",
    "Cook the pasta. Drain the pasta and add the chickpeas.",
    "Kok pastaen og hell av vannet. Tilsett kikertene.",
    "Brown the chickpeas and drain the fat.",
    "Simmer the chickpeas for 20 minutes.",
  ])("væsken i boksen helles ikke av: %s", (step) => {
    expect(withLiquid([CHICKPEAS, PASTA], [step])).toEqual([]);
  });

  it("tomater og kokosmelk brukes med væsken, om ikke kilden sier noe annet", () => {
    const step = "Drain the chickpeas and add the tomatoes and coconut milk.";
    expect(withLiquid([CHICKPEAS, TOMATOES, COCONUT], [step])).toEqual(["Kikerter"]);
    expect(withLiquid([TOMATOES, CHICKPEAS], ["Drain the tomatoes."])).toEqual([
      "Hermetiske tomater",
    ]);
  });

  it.each([
    "2 cups (480 g) chickpeas",
    "400 g canned chickpeas",
    "1 can chickpeas",
    "1 can (15 oz) chickpeas, undrained",
    "1 can (15 oz) chickpeas with their liquid",
    "1 can (9 oz drained weight) chickpeas",
  ])("vekten gjelder maten, eller væsken er med: %s", (source) => {
    expect(withLiquid([[source, "Kikerter"]], ["Drain the chickpeas."])).toEqual([]);
  });

  it("det varen ligger i, er ikke en beskjed om å bruke væsken", () => {
    const pineapple: Line = ["1 can (20 oz) pineapple chunks in juice", "Ananas, hermetisk"];
    expect(withLiquid([pineapple], ["Drain the pineapple chunks."])).toEqual(["Ananas, hermetisk"]);
    expect(withLiquid([pineapple], ["Add the pineapple with its juice."])).toEqual([]);
  });

  it("notatet fra modellen avgjør ingenting, og modellen kan ikke sette merket", () => {
    const noted: Line = [CHICKPEAS[0], "Kikerter", { note: "uten væsken", weightWithLiquid: true }];
    expect(withLiquid([noted], ["Simmer the chickpeas."])).toEqual([]);
    const [line] = withoutModelDecisions(recipeOf([noted])).ingredients;
    expect(line).not.toHaveProperty("weightWithLiquid");
  });
});

import { describe, expect, it } from "vitest";
import { recipeViews } from "@/lib/recipe-data.fixtures";
import {
  lineNameFor,
  measuredAmountText,
  shownQuantities,
  type QuantityRecipe,
} from "./practical-quantities";
import { shownPerServing } from "./rounded-portion";

const viewOf = (slug: string) => recipeViews.find((view) => view.slug === slug)!;
const amounts = (view: (typeof recipeViews)[number], scale: number, mode?: "exact") => {
  const shown = shownQuantities(view, scale, mode);
  return Object.fromEntries(
    view.ingredients.map((line, index) => [
      line.name,
      measuredAmountText(line, shown.lines[index]!),
    ]),
  );
};

const PORRIDGE = viewOf("havregrot");

describe("shownQuantities", () => {
  it("viser samme mengde i steget som på ingredienslinjen", () => {
    const shown = shownQuantities(PORRIDGE, 2.6);
    const texts = PORRIDGE.ingredients.map((line, index) => ({
      amount: measuredAmountText(line, shown.lines[index]!),
      isOats: /havregryn/iu.test(line.name),
    }));
    const oats = texts.find(({ isOats }) => isOats)!.amount!;
    // 45 g × 2,6 = 117 g, som veies som 120 g.
    expect(oats).toBe("120 g");
    expect(shown.stepText("Vei opp 45 g havregryn.")).toBe("Vei opp 120 g havregryn.");
  });

  it("regner nøyaktig når leseren har valgt det", () => {
    const line = PORRIDGE.ingredients.find(({ name }) => /havregryn/iu.test(name))!;
    expect(amounts(PORRIDGE, 2.6, "exact")[line.name]).toBe("117 g");
  });

  it("gir samme fysiske mengde i alle enhetene på en linje", () => {
    for (const view of recipeViews) {
      const shown = shownQuantities(view, 2.6);
      view.ingredients.forEach((line, index) => {
        const { options } = shown.lines[index]!;
        const grams = options.find(({ unit }) => unit === "g")?.quantity;
        const ml = options.find(({ unit }) => unit === "ml")?.quantity;
        if (grams === undefined || ml === undefined || !line.densityGramPerMl) return;
        expect(Math.abs(grams / ml / line.densityGramPerMl - 1), line.name).toBeLessThan(0.01);
      });
    }
  });

  it("lar prisen, men ikke næringen, følge egget som blir igjen i skålen", () => {
    const line = viewOf("ovnsbakt-lysing-med-urter-og-pinjekjerner").ingredients.find(({ name }) =>
      /egg/iu.test(name),
    )!;
    const recipe = {
      servings: 2,
      ingredients: [line],
      ingredientContributions: [
        { nutrients: { kcal: 80 }, environment: {}, priceCentralNok: 5, eatenGrams: 55 },
      ],
    } as unknown as QuantityRecipe & (typeof recipeViews)[number];
    // Til én brukes ett helt egg (5 kr), men det spises et halvt, som til to (40 kcal).
    const shown = shownQuantities(recipe, 0.5);
    expect(measuredAmountText(line, shown.lines[0]!)).toBe("1");
    expect(shownPerServing(recipe, shown, ({ nutrients }) => nutrients.kcal)).toBeCloseTo(40);
    const price = shownPerServing(recipe, shown, (c) => c.priceCentralNok, 1, "factor");
    expect(price).toBeCloseTo(5);
  });

  it("viser squashen i kikertgryten i antall, med samme næring ved eget porsjonstall", () => {
    const view = viewOf("kikertgryte-med-squash-og-peanottsmor");
    const index = view.ingredients.findIndex(({ name }) => name === "Squash");
    const line = view.ingredients[index]!;
    // USDA: 124 g per cup. 474–711 ml er 248–373 g, altså 0,87–1,31 squash à 285 g.
    const shown = shownQuantities(view, 1);
    const shownLine = shown.lines[index]!;
    expect(measuredAmountText(line, shownLine)).toBe("1–1½ stk");
    expect(lineNameFor(line, shownLine.options[0])).toBe("squash, hakket");
    expect(shownLine).toMatchObject({ factor: 1, eatenFactor: 1, scale: 1 });
    // Leseren kan bytte til oppskriftens eget volum.
    const inVolume = shownLine.options.find(({ unit }) => unit === "ml")!;
    expect(inVolume).toMatchObject({ quantity: 711, quantityMin: 474 });
    expect(lineNameFor(line, inVolume)).toBe("hakket squash");
  });

  it("viser løken i volum når antallet er for langt unna, og limesaften i skje", () => {
    const amountsFor = (slug: string, servings: number) => {
      const view = viewOf(slug);
      return amounts(view, servings / view.servings);
    };
    // ½ cup (118 ml) til seks er 0,41 løk, og 98 ml til fem er 0,34.
    expect(amountsFor("pico-de-gallo", 6)["Løk"]).toBe("125 ml");
    expect(amountsFor("pico-de-gallo", 5)["Løk"]).toBe("100 ml");
    // 1½ cup (355 ml) er 1,2 løk.
    expect(amountsFor("italiensk-kyllinggryte-med-tomat-og-sopp", 4)["Løk"]).toBe("1");
    const lime = [1, 2, 3, 4, 6].map((servings) => amountsFor("guacamole", servings)["Limesaft"]);
    expect(lime).toEqual(["½ ts", "1 ts", "1½ ts", "¼ stk", "1 ss"]);
    // Notatet «saft av ½ lime» følger antallet, og er borte når saften måles i skje.
    const guacamole = viewOf("guacamole");
    const index = guacamole.ingredients.findIndex(({ name }) => name === "Limesaft");
    const noteFor = (servings: number) =>
      shownQuantities(guacamole, servings / guacamole.servings).noteOf(index);
    expect([4, 6, 8].map(noteFor)).toEqual(["saft av ¼ lime", undefined, "saft av ½ lime"]);
  });

  it("lar næringen følge det leseren måler opp", () => {
    const line = (grams: number, kcal: number) => ({
      view: { displayQuantity: grams, displayUnit: "g", isMetricInSource: true },
      contribution: { grams, nutrients: { kcal }, environment: {} },
    });
    const { quantityRule } = PORRIDGE.ingredients[0]!;
    const lines = [line(45, 170), line(100, 50)];
    const recipe = {
      servings: 1,
      ingredients: lines.map(({ view }) => ({ name: "a", quantityRule, ...view })),
      ingredientContributions: lines.map(({ contribution }) => contribution),
    } as unknown as QuantityRecipe & (typeof recipeViews)[number];
    const shown = shownQuantities(recipe, 2.6);
    // 117 g blir 120 g, og 260 g blir 250 g: (170 × 120/45 + 50 × 250/100) ÷ 2,6 porsjoner.
    const perServing = shownPerServing(recipe, shown, ({ nutrients }) => nutrients.kcal);
    expect(shown.lines.map(({ options: [first] }) => first!.quantity)).toEqual([120, 250]);
    expect(perServing).toBeCloseTo((170 * (120 / 45) + 50 * 2.5) / 2.6, 6);
  });
});

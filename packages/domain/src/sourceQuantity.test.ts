import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "./recipe";
import { accountForSourceLines, lostSourceQuantities, statesQuantity } from "./sourceQuantity";

/** Fasiten er lest av for hånd fra linjene, ikke hentet fra koden. Falafel-linjen er ordrett fra kilden. */
const FALAFEL_OIL = "½ cup vegetable oil (sunflower or corn oil) for frying";

const WITH_QUANTITY = [
  // Faktiske kildelinjer fra importerte oppskrifter.
  FALAFEL_OIL,
  "120 g (½ cup or 4 oz) wheat flour",
  "White sugar, 1 cup (200 g)",
  "Bananas (the riper the better), mashed, 3 ea. (243–456 g)",
  "Juice of ½ lime",
  "1 bunch of fresh cilantro",
  "1 can (14–16 oz) of peeled, diced tomatoes",
  "2 oz (50 g) 2–3 day-old white bread (optional—leave out for a thinner soup)",
  "1 loaf of Italian or French bread, sliced ½ inch thick on the bias",
  "1 pakke vegansk kjøttdeig",
  "⅓ pt (2.4 dl) iced water",
  "1½ cups yogurt",
  "2–3 tbsp milk (optional)",
  "¼ tsp salt (or to taste)",
  // Skrivemåter.
  "1/2 cup oil",
  "1 1/2 cups oil",
  "1-1/2 cups oil",
  "1 ½ cups oil",
  "0.5 cup oil",
  "0,5 dl olje",
  "⅜ cup sugar",
  "4oz butter",
  "8-oz package cream cheese",
  "8 fl. oz. milk",
  "2 lbs potatoes",
  "2 to 3 cups water",
  "a cup of oil",
  "half a cup of oil",
  "one cup oil",
  "one and a half cups oil",
  "en halv kopp olje",
  "to ss olje",
  "en boks tomater",
  "saft av 1 sitron",
  "half a lemon",
  "two eggs",
  "olje til steking, ca. 2 dl",
  "Vegetable oil for frying (about 2 cups)",
  "Løk, rød 2 stk",
  "Egg 3",
  "2 cm fersk ingefær",
  "1 9-inch pie crust",
  // Norske og engelske tallord uten mål.
  "to egg",
  "tre gulrøtter",
  "fire poteter",
  "fem tomater",
  "én løk",
  "en halv løk",
  "saft av en halv sitron",
  "saft av to sitroner",
  "a dozen eggs",
  "to eller tre egg",
  "1 cup half and half",
  "five eggs",
  "3 spice bags",
];

const WITHOUT_QUANTITY = [
  // Relativ mengde: regnes ut av koden etter egen regel (ADR 0184 pkt. 9).
  "about ¾ the weight of Mozzarella cheese as the tomato, sliced",
  "½ oz butter per pound of potatoes",
  "salt etter smak",
  "Salt etter behov",
  "Kosher salt or sea salt",
  "A few basil leaves",
  "Masse basilikum",
  "Olivenolje til steking",
  "Oil, for deep frying",
  "Hot sauce, to taste",
  "to taste: salt",
  "Seafood (add curry powder for curry flavor)",
  "1 pinch salt",
  "1 pinch of fine-grain salt",
  "a generous pinch of salt",
  "1 dash of ground nutmeg (optional)",
  "en klype salt",
  "en god neve persille",
  "Bread, sliced ½ inch thick",
  "2 % milk, for brushing",
  "Mel type 00, til baking",
  "00 flour, for dusting",
  "Pepper (see note 2)",
  "Water at 40 °C",
  "Half and half, for serving",
  "Vann, kokt i 10 minutter",
  "Vitamin B12-beriket gjærflak",
  "to serve: lemon wedges",
  "To garnish, parsley",
  "Oil, to coat",
  "Bread, to slice",
  "Fire roasted tomatoes",
  "Fire-roasted tomatoes",
  "half the weight of the tomato in mozzarella",
  "salt (se tips 1)",
  "7-spice mix, to taste",
  "Five spice powder",
  "Five-spice powder",
  // Kjent begrensning: en artikkel rett foran varen kan ikke skilles fra «en god olivenolje».
  "en god olivenolje",
  "en løk",
];

describe("statesQuantity", () => {
  it.each(WITH_QUANTITY)("oppgir en mengde: «%s»", (line) => {
    expect(statesQuantity(line)).toBe(true);
  });
  it.each(WITHOUT_QUANTITY)("oppgir ingen mengde: «%s»", (line) => {
    expect(statesQuantity(line)).toBe(false);
  });
});

const line = (partial: Partial<RecipeIngredient>): RecipeIngredient => ({
  ingredientId: "ing-x",
  optional: false,
  ...partial,
});
const grams = (quantity: number, ...sourceLines: string[]) =>
  line({
    displayQuantity: quantity,
    displayUnit: "g",
    canonicalQuantity: quantity,
    canonicalUnit: "g",
    sourceLines,
  });
const unspecified = (...sourceLines: string[]) =>
  line({ unspecifiedQuantity: true, ...(sourceLines.length > 0 ? { sourceLines } : {}) });

describe("lostSourceQuantities", () => {
  it("falafel: «½ cup … for frying» som ble en linje uten mengde, er tapt", () => {
    const lost = lostSourceQuantities([
      grams(480, "2 cups (480 g) chickpeas, drained"),
      unspecified(FALAFEL_OIL),
      unspecified(),
    ]);
    expect([...lost]).toEqual([[1, FALAFEL_OIL]]);
  });

  it("en linje som er uten mengde i kilden, er ikke tapt", () => {
    expect(lostSourceQuantities([unspecified("salt etter smak"), unspecified()]).size).toBe(0);
  });

  it("en kildelinje delt på to ingredienser er ikke tapt når én av dem har mengden", () => {
    const bread = "1 slice of bread, toasted and buttered";
    expect(lostSourceQuantities([grams(30, bread), unspecified(bread)]).size).toBe(0);
  });
});

describe("accountForSourceLines", () => {
  const source = ["2 cups (480 g) chickpeas, drained", FALAFEL_OIL, "Salt"];

  it("alt gjort rede for: ingen funn, og en kildelinje uten mengde kan utelates", () => {
    expect(
      accountForSourceLines(source, [grams(480, source[0]!), grams(108, FALAFEL_OIL)]),
    ).toEqual({ missing: [], lost: [], unknown: [] });
  });

  it("finner både linjer som mangler helt, og linjer som har mistet mengden", () => {
    expect(accountForSourceLines(source, [unspecified(FALAFEL_OIL)])).toEqual({
      missing: [source[0]],
      lost: [FALAFEL_OIL],
      unknown: [],
    });
  });

  it("uten koblinger mangler alle linjene med mengde", () => {
    expect(accountForSourceLines(source, [grams(480), unspecified()]).missing).toEqual([
      source[0],
      FALAFEL_OIL,
    ]);
  });

  it("avviser en kobling som ikke står i kilden, men tåler ulike mellomrom", () => {
    const result = accountForSourceLines(
      ["1  cup\tflour"],
      [grams(120, "1 cup flour"), grams(5, "1 cup sugar")],
    );
    expect(result).toEqual({ missing: [], lost: [], unknown: ["1 cup sugar"] });
  });

  it("to like kildelinjer krever to koblinger", () => {
    const twice = ["1 tomato", "1 tomato"];
    expect(accountForSourceLines(twice, [grams(95, "1 tomato")]).missing).toEqual(["1 tomato"]);
    expect(accountForSourceLines(twice, [grams(190, ...twice)]).missing).toEqual([]);
  });
});

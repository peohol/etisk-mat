import { describe, expect, it } from "vitest";
import {
  crossCheckIngredientQuantities,
  parseSourceMassOrVolume,
  quantitiesNotInSource,
  quantityFoundInText,
} from "./quantityCrossCheck";
import { containsQuantityRange } from "./quantityRange";
import type { RecipeIngredient } from "./recipe";
import { statesQuantity } from "./sourceQuantity";

describe("parseSourceMassOrVolume", () => {
  it("parser heltall + masse-/volumenheter til kanonisk mengde", () => {
    expect(parseSourceMassOrVolume("200 g hvetemel")).toEqual({
      line: "200 g hvetemel",
      quantity: 200,
      unit: "g",
    });
    expect(parseSourceMassOrVolume("2 dl fløte")).toMatchObject({ quantity: 200, unit: "ml" });
    expect(parseSourceMassOrVolume("1 kg poteter")).toMatchObject({ quantity: 1000, unit: "g" });
    expect(parseSourceMassOrVolume("0,5 l melk")).toMatchObject({ quantity: 500, unit: "ml" });
    expect(parseSourceMassOrVolume("1 ss olje")).toMatchObject({ quantity: 15, unit: "ml" });
    expect(parseSourceMassOrVolume("2 ts salt")).toMatchObject({ quantity: 10, unit: "ml" });
  });

  it("tåler enhet som henger på tallet og engelske enhetsord", () => {
    expect(parseSourceMassOrVolume("200g mel")).toMatchObject({ quantity: 200, unit: "g" });
    expect(parseSourceMassOrVolume("100 grams sugar")).toMatchObject({ quantity: 100, unit: "g" });
    expect(parseSourceMassOrVolume("2 tbsp oil")).toMatchObject({ quantity: 30, unit: "ml" });
  });

  it("parser desimaler (komma og punktum) og brøker", () => {
    expect(parseSourceMassOrVolume("1,5 dl rømme")).toMatchObject({ quantity: 150, unit: "ml" });
    expect(parseSourceMassOrVolume("1.5 dl rømme")).toMatchObject({ quantity: 150, unit: "ml" });
    // To desimaler er entydig desimal (ikke tusenskille): «1,50 dl» = 1,5 dl.
    expect(parseSourceMassOrVolume("1,50 dl rømme")).toMatchObject({ quantity: 150, unit: "ml" });
    expect(parseSourceMassOrVolume("½ dl sirup")).toMatchObject({ quantity: 50, unit: "ml" });
    expect(parseSourceMassOrVolume("1/2 dl sirup")).toMatchObject({ quantity: 50, unit: "ml" });
    expect(parseSourceMassOrVolume("1 ½ dl vann")).toMatchObject({ quantity: 150, unit: "ml" });
    expect(parseSourceMassOrVolume("1 1/2 dl vann")).toMatchObject({ quantity: 150, unit: "ml" });
  });

  it("returnerer null for tellinger, ukjente enheter, intervaller og linjer uten ledende tall", () => {
    expect(parseSourceMassOrVolume("2 gulrøtter, i terninger")).toBeNull();
    expect(parseSourceMassOrVolume("2 fedd hvitløk")).toBeNull();
    expect(parseSourceMassOrVolume("1 cup red lentils")).toBeNull();
    expect(parseSourceMassOrVolume("4 oz butter")).toBeNull();
    expect(parseSourceMassOrVolume("2-3 dl vann")).toBeNull();
    expect(parseSourceMassOrVolume("2–3 dl vann")).toBeNull();
    expect(parseSourceMassOrVolume("2 til 3 dl vann")).toBeNull();
    // Tvetydig gruppert tusenskille (engelsk «1,000» = 1000, men «1,5» = desimal): hoppes over.
    expect(parseSourceMassOrVolume("1,000 g flour")).toBeNull();
    expect(parseSourceMassOrVolume("1.000 ml stock")).toBeNull();
    expect(parseSourceMassOrVolume("10,000 g")).toBeNull();
    expect(parseSourceMassOrVolume("salt etter behov")).toBeNull();
    expect(parseSourceMassOrVolume("Saft av 1 sitron")).toBeNull();
    expect(parseSourceMassOrVolume("0 g noe")).toBeNull();
  });
});

function ingredient(partial: Partial<RecipeIngredient>): RecipeIngredient {
  return { ingredientId: "ing-x", optional: false, ...partial } as RecipeIngredient;
}

describe("crossCheckIngredientQuantities", () => {
  it("godtar når alle eksplisitte kildemengder gjenfinnes kanonisk", () => {
    const lines = ["200 g mel", "2 dl melk", "1 cup lentils", "2 carrots"];
    const ingredients = [
      ingredient({ canonicalQuantity: 200, canonicalUnit: "g" }),
      ingredient({ canonicalQuantity: 200, canonicalUnit: "ml" }),
    ];
    expect(crossCheckIngredientQuantities(lines, ingredients)).toEqual([]);
  });

  it("flagger et kildetall som ikke finnes igjen i utkastet", () => {
    const lines = ["2 dl fløte"]; // 200 ml forventet
    const ingredients = [ingredient({ canonicalQuantity: 20, canonicalUnit: "ml" })];
    const mismatches = crossCheckIngredientQuantities(lines, ingredients);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]).toMatchObject({ sourceQuantity: 200, unit: "ml" });
  });

  it("krever like mange like mengder (multiset, ikke bare tilstedeværelse)", () => {
    const lines = ["1 dl vann", "1 dl olje"]; // to × 100 ml
    const ingredients = [ingredient({ canonicalQuantity: 100, canonicalUnit: "ml" })];
    expect(crossCheckIngredientQuantities(lines, ingredients)).toHaveLength(1);
  });

  it("skiller masse og volum (200 g matcher ikke 200 ml)", () => {
    const lines = ["200 g smør"];
    const ingredients = [ingredient({ canonicalQuantity: 200, canonicalUnit: "ml" })];
    expect(crossCheckIngredientQuantities(lines, ingredients)).toHaveLength(1);
  });

  it("hopper over kilder uten deterministisk avlesbare mengder", () => {
    const lines = ["1 cup lentils", "2 carrots", "salt etter behov"];
    expect(crossCheckIngredientQuantities(lines, [])).toEqual([]);
  });

  describe("en linje med både volum og vekt (#978)", () => {
    const missing = (lines: string[], ...drafted: [number, "g" | "ml"][]) =>
      crossCheckIngredientQuantities(
        lines,
        drafted.map(([canonicalQuantity, canonicalUnit]) =>
          ingredient({ canonicalQuantity, canonicalUnit }),
        ),
      ).map(({ line }) => line);

    it.each<[string, number, "g" | "ml"]>([
      ["4 ss misopaste (70 g)", 70, "g"],
      ["4 ss misopaste (70 g)", 60, "ml"], // 4 × 15 ml
      ["1 dl/60 g hvetemel", 60, "g"],
      ["1 ts salt (5 ml / 6 g)", 6, "g"],
      ["2 tbsp butter (about 1 oz)", 28, "g"],
      ["4 ss misopaste (70 g, anslått vekt)", 70, "g"],
    ])("«%s» godtar %d %s", (line, quantity, unit) => {
      expect(missing([line], [quantity, unit])).toEqual([]);
    });

    it.each<[string, number, "g" | "ml"]>([
      ["4 ss misopaste (70 g)", 80, "g"],
      ["4 ss misopaste (70 g)", 70, "ml"],
      ["4 ss misopaste", 70, "g"],
      ["1 dl fløte (35 g fett)", 35, "g"],
      ["200 g smør (2 dl)", 200, "ml"],
    ])("«%s» godtar ikke %d %s", (line, quantity, unit) => {
      expect(missing([line], [quantity, unit])).toEqual([line]);
    });

    it("lar ikke en linje med to mål ta mengden en annen linje trenger", () => {
      const lines = ["4 ss misopaste (70 g)", "4 ss olje"];
      expect(missing(lines, [60, "ml"], [70, "g"])).toEqual([]);
      expect(missing([...lines].reverse(), [60, "ml"], [70, "g"])).toEqual([]);
      expect(missing(["4 ss miso (70 g)", "70 g smør"], [70, "g"])).toHaveLength(1);
    });
  });

  it("flagger ikke gruppert tusenskille som avvik (1,000 g → 1000 g er gyldig)", () => {
    const lines = ["1,000 g flour"];
    const ingredients = [ingredient({ canonicalQuantity: 1000, canonicalUnit: "g" })];
    expect(crossCheckIngredientQuantities(lines, ingredients)).toEqual([]);
  });
});

describe("quantityFoundInText (ADR 0181)", () => {
  it("gjenfinner tellinger og masse-/volummengder i teksten", () => {
    expect(quantityFoundInText(["¼ chili"], { displayQuantity: 0.25, displayUnit: "stk" })).toBe(
      true,
    );
    expect(quantityFoundInText(["½ agurk"], { displayQuantity: 0.5, displayUnit: "stk" })).toBe(
      true,
    );
    expect(quantityFoundInText(["ca. 2 ss"], { displayQuantity: 2, displayUnit: "ss" })).toBe(true);
    expect(quantityFoundInText(["0,3 dl"], { displayQuantity: 2, displayUnit: "ss" })).toBe(true);
    expect(
      quantityFoundInText(["100 g, i terninger"], { displayQuantity: 100, displayUnit: "g" }),
    ).toBe(true);
  });

  it("godtar en riktig omregning av cups, oz og lb, men ikke et annet tall (#609)", () => {
    const oil = ["½ cup vegetable oil (sunflower or corn oil) for frying"];
    // ½ × 236,6 ml = 118 ml (US cup), ½ × 240 ml = 120 ml (etikett-cup).
    expect(quantityFoundInText(oil, { displayQuantity: 118, displayUnit: "ml" })).toBe(true);
    expect(quantityFoundInText(oil, { displayQuantity: 120, displayUnit: "ml" })).toBe(true);
    expect(quantityFoundInText(oil, { displayQuantity: 8, displayUnit: "ss" })).toBe(true);
    expect(quantityFoundInText(oil, { displayQuantity: 173, displayUnit: "ml" })).toBe(false);
    // Volum er ikke masse, og et mål er ikke et antall.
    expect(quantityFoundInText(oil, { displayQuantity: 118, displayUnit: "g" })).toBe(false);
    expect(quantityFoundInText(oil, { displayQuantity: 0.5, displayUnit: "stk" })).toBe(false);
    // 4 × 28,35 g = 113 g; 1½ × 453,6 g = 680 g.
    expect(quantityFoundInText(["4 oz butter"], { displayQuantity: 113, displayUnit: "g" })).toBe(
      true,
    );
    expect(quantityFoundInText(["1½ lb beef"], { displayQuantity: 680, displayUnit: "g" })).toBe(
      true,
    );
    expect(quantityFoundInText(["1–2 cups oil"], { displayQuantity: 237, displayUnit: "ml" })).toBe(
      false,
    );
  });

  // Hver linje som oppdages som en tapt mengde, skal kunne rettes med mengden den oppgir. Regnet for hånd
  // med 1 cup = 237 ml, 1 oz = 28,35 g, 1 ts = 5 ml og 1 ss = 15 ml.
  it.each([
    ["a cup of oil", 237, "ml"],
    ["one cup oil", 237, "ml"],
    ["half a cup of oil", 118, "ml"],
    ["a quarter of a cup of oil", 59, "ml"],
    ["three quarters of a cup of oil", 177, "ml"],
    ["two-thirds cup sugar", 158, "ml"],
    ["one and a half cups oil", 355, "ml"],
    ["1 and a half cups oil", 355, "ml"],
    ["1-1/2 cups oil", 355, "ml"],
    ["a cup and a half of milk", 355, "ml"],
    ["two half chickens", 2, "stk"],
    ["Eggs (two)", 2, "stk"],
    ["1 and 1/2 cups oil", 355, "ml"],
    ["½ a cup of oil", 118, "ml"],
    ["1⁄2 cup oil", 118, "ml"],
    ["8-oz package cream cheese", 227, "g"],
    ["100-g pakke", 100, "g"],
    ["1 heaped tbsp flour", 1, "ss"],
    ["1 (heaping) tbsp tomato paste", 1, "ss"],
    ["a (scant) cup of milk", 237, "ml"],
    ["1/2 (toppet) ts salt", 0.5, "ts"],
    ["1 (small) onion", 1, "stk"],
    ["1 tbs oil", 1, "ss"],
    ["Olje – 2 dl", 200, "ml"],
    ["en halv kopp olje", 118, "ml"],
    ["to ss olje", 2, "ss"],
    ["en ts salt", 1, "ts"],
    ["halvannen dl fløte", 150, "ml"],
    ["to og en halv dl fløte", 250, "ml"],
    ["two eggs", 2, "stk"],
    ["to egg", 2, "stk"],
    ["tre gulrøtter", 3, "stk"],
    ["fire poteter", 4, "stk"],
    ["en halv løk", 0.5, "stk"],
    ["saft av en halv sitron", 0.5, "stk"],
    ["juice from two lemons", 2, "stk"],
    ["a dozen eggs", 12, "stk"],
    ["half a dozen eggs", 6, "stk"],
    ["½ a dozen eggs", 6, "stk"],
    ["to dusin egg", 24, "stk"],
    ["en boks tomater", 1, "stk"],
  ])("«%s» oppgir en mengde og kan rettes til %s %s", (text, displayQuantity, displayUnit) => {
    expect(statesQuantity(text)).toBe(true);
    expect(quantityFoundInText([text], { displayQuantity, displayUnit })).toBe(true);
    expect(quantityFoundInText([text], { displayQuantity: displayQuantity * 2, displayUnit })).toBe(
      false,
    );
  });

  it.each([
    ["2 to 3 cups oil", 474, 711, "ml"],
    ["2 or 3 cups oil", 474, 711, "ml"],
    ["2 cups to 3 cups oil", 474, 711, "ml"],
    ["two or three cups oil", 474, 711, "ml"],
    ["2 eller 3 dl olje", 200, 300, "ml"],
    ["2 to 3 tbsp oil", 2, 3, "ss"],
    ["two to three eggs", 2, 3, "stk"],
    ["to til tre egg", 2, 3, "stk"],
    ["en eller to løk", 1, 2, "stk"],
    ["Lemon, one or two", 1, 2, "stk"],
  ])("«%s» er et intervall: bare høyeste verdi er kildens mengde", (text, low, high, unit) => {
    expect(statesQuantity(text)).toBe(true);
    expect(containsQuantityRange(text)).toBe(true);
    const found = (displayQuantity: number) =>
      quantityFoundInText([text], { displayQuantity, displayUnit: unit });
    expect(found(high)).toBe(true);
    expect(found(low)).toBe(false);
    expect(found((low + high) / 2)).toBe(false);
  });

  it("leser ikke brøken i et blandet tall som en egen mengde", () => {
    for (const text of ["1 ½ cups oil", "1 1/2 cups oil", "one and a half cups oil"]) {
      expect(quantityFoundInText([text], { displayQuantity: 118, displayUnit: "ml" })).toBe(false);
    }
  });

  it("«½ cup or 4 oz» er to mål for samme mengde, ikke et intervall", () => {
    const flour = "120 g (½ cup or 4 oz) wheat flour";
    expect(containsQuantityRange(flour)).toBe(false);
    expect(quantityFoundInText([flour], { displayQuantity: 113, displayUnit: "g" })).toBe(true);
  });

  it("gjenfinner ikke anslag, nedre verdi i et intervall, relative mengder eller feil tall", () => {
    expect(quantityFoundInText([], { displayQuantity: 1, displayUnit: "ts" })).toBe(false);
    expect(quantityFoundInText(["etter smak"], { displayQuantity: 1, displayUnit: "ts" })).toBe(
      false,
    );
    expect(quantityFoundInText(["1–2 ss"], { displayQuantity: 1, displayUnit: "ss" })).toBe(false);
    expect(
      quantityFoundInText(["ca. ¾ av tomatens vekt"], { displayQuantity: 0.75, displayUnit: "g" }),
    ).toBe(false);
    expect(quantityFoundInText(["¼ chili"], { displayQuantity: 1, displayUnit: "stk" })).toBe(
      false,
    );
    // Et tall med masseenhet er ikke en telling.
    expect(quantityFoundInText(["2 g"], { displayQuantity: 2, displayUnit: "stk" })).toBe(false);
  });
});

describe("quantityFoundInText med sammensatte mål (#689)", () => {
  // Regnet for hånd: 453,6 + 4 × 28,35 = 567 g; 237 + 2 × 15 = 267 ml; 2 × 14 × 28,35 = 794 g.
  it.each([
    ["1 lb 4 oz beef", 567, "g"],
    ["1 cup plus 2 tbsp milk", 267, "ml"],
    ["2 x 400 g hakkede tomater", 800, "g"],
    ["2 (14 oz) cans tomatoes", 794, "g"],
    ["2 cans (400 g each) beans", 800, "g"],
  ])("«%s» er %s %s", (text, displayQuantity, displayUnit) => {
    expect(quantityFoundInText([text], { displayQuantity, displayUnit })).toBe(true);
  });

  it("legger ikke sammen to mål for samme mengde", () => {
    const text = "1 cup (240 ml) milk";
    expect(quantityFoundInText([text], { displayQuantity: 480, displayUnit: "ml" })).toBe(false);
  });

  it("ganger ikke antall varer med vekten av alle", () => {
    const text = "3 bananas (300 g)";
    expect(quantityFoundInText([text], { displayQuantity: 900, displayUnit: "g" })).toBe(false);
  });
});

describe("quantitiesNotInSource (#689)", () => {
  const line = (source: string | undefined, displayQuantity: number, displayUnit: string) => ({
    ...(source === undefined ? {} : { sourceLines: [source] }),
    displayQuantity,
    displayUnit,
  });

  it.each([
    ["Potatoes", 800, "g"],
    ["Butter", 15, "g"],
    ["½ cucumber, peeled", 150, "g"],
    ["4 cups heavy cream", 930, "g"],
    ["1 slice of bread, toasted and buttered", 10, "g"],
    ["White pepper, to taste", 0.25, "ts"],
  ])("finner mengden modellen har anslått for «%s»", (source, quantity, unit) => {
    expect([...quantitiesNotInSource([line(source, quantity, unit)], []).keys()]).toEqual([0]);
  });

  it.each([
    ["½ cucumber, peeled", 0.5, "stk"],
    ["4 cups heavy cream", 948, "ml"],
    ["Juice of a lemon", 1, "stk"],
    ["en løk", 1, "stk"],
    ["et par egg", 2, "stk"],
    ["a couple of tablespoons oil", 2, "ss"],
    ["1,000 g flour", 1000, "g"],
    ["White sugar, 1 cup (200 g)", 200, "g"],
  ])("godtar kildens egen mengde: «%s» er %s %s", (source, quantity, unit) => {
    expect(quantitiesNotInSource([line(source, quantity, unit)], []).size).toBe(0);
  });

  it("leser en ingrediens uten kildelinje av trinnene", () => {
    const steps = ["Ha linsene i gryta med 5 dl vann."];
    expect(quantitiesNotInSource([line(undefined, 500, "ml")], steps).size).toBe(0);
    expect(quantitiesNotInSource([line(undefined, 600, "ml")], steps).get(0)).toContain("600 ml");
  });

  it("ser bort fra linjer uten mengde", () => {
    expect(quantitiesNotInSource([{ sourceLines: ["Salt"] }], []).size).toBe(0);
  });
});

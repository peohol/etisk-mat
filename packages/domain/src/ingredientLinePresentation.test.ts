import { describe, expect, it } from "vitest";
import {
  isMetricInSource,
  practicalMeasure,
  presentIngredientLine,
  purchaseName,
} from "./ingredientLinePresentation";
import { RecipeIngredient } from "./recipe";

const line = (over: Partial<RecipeIngredient>): RecipeIngredient =>
  RecipeIngredient.parse({
    ingredientId: "ing-x",
    optional: false,
    sourceLines: ["kilde"],
    ...(over.displayQuantity === undefined
      ? { unspecifiedQuantity: true }
      : {
          canonicalQuantity: over.displayQuantity,
          canonicalUnit: over.displayUnit === "ml" ? "ml" : "g",
        }),
    ...over,
  });
const grams = (over: Partial<RecipeIngredient> = {}) =>
  line({ displayQuantity: 250, displayUnit: "g", ...over });
const nameOf = (value: RecipeIngredient, name: string) => presentIngredientLine(value, name).name;

describe("egenskaper ved varen", () => {
  it.each([
    [{ form: "kvernet" }, "Kalvekjøtt", "kvernet kalvekjøtt"],
    [{ condition: "tørket" }, "Kikerter", "tørkede kikerter"],
    [{ condition: "frossen" }, "Spinat", "frossen spinat"],
    [{ condition: "fersk" }, "Brød", "ferskt brød"],
    [{ condition: "hermetisk", form: "i terninger" }, "Tomater", "hermetiske tomater i terninger"],
    [{ form: "malt" }, "Spisskummen", "malt spisskummen"],
    [{ form: "hel" }, "Spisskummen", "hel spisskummen"],
    [{ form: "filet" }, "Laks", "laksefilet"],
  ] as const)("%o av %s blir «%s»", (over, name, expected) => {
    expect(nameOf(grams(over), name)).toBe(expected);
    expect(purchaseName(grams(over), name)).toBe(expected);
  });

  it("det man gjør selv, står i fremgangsmåten, men hører med når mengden er målt etterpå", () => {
    expect(nameOf(grams({ form: "finhakket" }), "Løk")).toBe("løk");
    const byVolume = line({ displayQuantity: 360, displayUnit: "ml", form: "hakket" });
    expect(nameOf(byVolume, "Løk")).toBe("hakket løk");
    expect(presentIngredientLine(byVolume, "Løk").countedName).toBe("løk, hakket");
    // I butikken er det løken man trenger.
    expect(purchaseName(byVolume, "Løk")).toBe("løk");
  });

  it("handlelisten tar ikke med tilstander man sørger for selv", () => {
    const butter = grams({ condition: "romtemperert" });
    expect(nameOf(butter, "Smør")).toBe("romtemperert smør");
    expect(purchaseName(butter, "Smør")).toBe("smør");
    expect(purchaseName(grams({ condition: "iskaldt" }), "Vann")).toBe("vann");
  });

  it("sammenligner hele ord, og ikke med det som står etter «eller»", () => {
    const of = (over: Partial<RecipeIngredient>, name: string) => nameOf(grams(over), name);
    expect(of({ form: "hel", note: "helst svart" }, "Pepper")).toBe("hel pepper");
    expect(of({ condition: "fersk", note: "eller fersk persille" }, "Koriander")).toBe(
      "fersk koriander",
    );
    expect(of({ condition: "saltet", note: "eller usaltet" }, "Smør")).toBe("saltet smør");
  });

  it("mister ikke en egenskap", () => {
    expect(nameOf(grams({ form: "grovt" }), "Salt")).toBe("grovt salt");
    expect(nameOf(grams({ form: "marinert" }), "Oksekjøtt")).toBe("marinert oksekjøtt");
    expect(nameOf(grams({ form: "gravet" }), "Ørret")).toBe("ørret, gravet");
  });

  it("gjentar ikke det navnet eller notatet alt sier", () => {
    expect(nameOf(grams({ condition: "tørket" }), "Tørkede aprikoser")).toBe("tørkede aprikoser");
    expect(presentIngredientLine(grams({ condition: "moden", note: "modne" }), "Tomat")).toEqual({
      name: "tomat",
      details: "modne",
    });
  });

  it("leser størrelsen naturlig: «stort egg»", () => {
    const egg = line({ displayQuantity: 1, displayUnit: "stk", canonicalUnit: "g", note: "stort" });
    expect(presentIngredientLine(egg, "Egg")).toEqual({ name: "stort egg" });
  });
});

describe("mengder kokken ikke skal måle opp", () => {
  const BUTTER = "anslått mengde (kilden oppgir ingen); rikelig, til steking";

  it("viser «rikelig med smør til steking» og holder anslaget for seg", () => {
    expect(presentIngredientLine(grams({ displayQuantity: 29, note: BUTTER }), "Smør")).toEqual({
      name: "rikelig med smør til steking",
      estimateBasis: "",
    });
  });

  it("en valgfri linje uten mengde er gyldig og beholder bruken", () => {
    const garlic = line({ optional: true, note: "valgfritt" });
    expect(garlic.optional).toBe(true);
    expect(presentIngredientLine(garlic, "Hvitløk")).toEqual({ name: "hvitløk" });
    expect(nameOf(line({ note: "etter smak" }), "Salt")).toBe("salt etter smak");
    expect(nameOf(line({ note: "en klype" }), "Salt")).toBe("en klype salt");
  });

  it("skiller det som bare forklarer regnestykket, fra det kokken trenger", () => {
    const bread = grams({
      note: "anslått mengde (kilden oppgir ingen), én vanlig porsjon per person, vekten er lånt fra «Loff»; til servering",
    });
    expect(presentIngredientLine(bread, "Challah")).toEqual({
      name: "challah til servering",
      estimateBasis: "én vanlig porsjon per person",
      calculationNote: "vekten er lånt fra «Loff»",
    });
    const salmon = grams({
      note: "uten skinn og bein. Kilden bruker villaks, men næring og klima er regnet for oppdrettslaks",
    });
    expect(presentIngredientLine(salmon, "Laks")).toEqual({
      name: "laks",
      details: "uten skinn og bein",
      calculationNote: "Kilden bruker villaks, men næring og klima er regnet for oppdrettslaks",
    });
  });
});

describe("practicalMeasure", () => {
  const measure = (displayQuantity: number, source: string, name: string) =>
    practicalMeasure(grams({ displayQuantity, sourceLines: [source] }), { canonicalName: name });

  it("bruker kildens skjemål i stedet for noen få gram", () => {
    expect(measure(2.3, "Baking soda, ½ tsp (2.3 g)", "Natron")).toEqual({
      quantity: 0.5,
      unit: "ts",
    });
    // Mye nok til å veies.
    expect(measure(60, "60 g/4 tablespoons butter", "Smør")).toBeUndefined();
  });

  it("måler væske i ml når kilden oppgir volumet, men veier mel", () => {
    const buttermilk = measure(81, "Sour milk or buttermilk, ⅓ cup (81 g)", "Kjernemelk");
    expect(buttermilk?.unit).toBe("ml");
    // En amerikansk kopp er 236,6 ml.
    expect(buttermilk?.quantity).toBeCloseTo(78.9, 1);
    expect(measure(250, "All-purpose flour, 2 cups (250 g)", "Hvetemel")).toBeUndefined();
    expect(measure(200, "200 g milk", "Melk")).toBeUndefined();
  });

  it.each([
    [270, "Water, 1 cup + 2 tbsp (270 g)", "Vann"],
    [12, "Salt, 1 tbsp + 1 tsp (12 g)", "Salt"],
    [240, "Milk, 1 cup (240 g), plus 1 tbsp for brushing", "Melk"],
    [300, "300 g vegetable broth (made with 1 tsp stock powder)", "Grønnsakskraft"],
    [4, "1–2 tsp (4 g) cinnamon", "Kanel"],
    [4, "1 to 2 tsp (4 g) cinnamon", "Kanel"],
    [4, "a heaping tsp (4 g) cinnamon", "Kanel"],
  ])("viser vekten når målet ikke gjelder hele mengden: %i g av «%s»", (quantity, source, name) => {
    expect(measure(quantity, source, name)).toBeUndefined();
  });

  it("kontrollerer målet mot tettheten når den er kjent", () => {
    const salt = grams({ displayQuantity: 6, sourceLines: ["1 tsp (6 g) salt"] });
    const withDensity = (densityGramPerMl: number) =>
      practicalMeasure(salt, { canonicalName: "Salt", densityGramPerMl });
    expect(withDensity(1.2)).toEqual({ quantity: 1, unit: "ts" });
    expect(withDensity(0.4)).toBeUndefined();
  });
});

describe("isMetricInSource", () => {
  const states = (displayQuantity: number, displayUnit: "g" | "ml", source: string) =>
    isMetricInSource({ displayQuantity, displayUnit, sourceLines: [source] });

  it("kjenner igjen kildens egne gram og ml", () => {
    expect(states(575, "ml", "5.75 dl (575 ml) water")).toBe(true);
    expect(states(600, "ml", "6 dl melk")).toBe(true);
    expect(states(1000, "ml", "1 liter vann")).toBe(true);
    expect(states(1350, "g", "3 lbs (1350 g), chicken parts")).toBe(true);
  });

  it("er ikke fornøyd med en omregnet mengde", () => {
    expect(states(237, "ml", "1 cup water")).toBe(false);
    expect(states(1420, "ml", "3 pints water")).toBe(false);
    expect(states(681, "g", "1¼–1½ pounds of fish")).toBe(false);
    // Tallet er et annet mål enn det på linjen.
    expect(states(100, "ml", "100 g carrots")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { practicalQuantities, type PracticalLine } from "./engine";
import { lineQuantityRule } from "./rules";
import {
  findTextAmounts,
  quantityNumberText,
  scaleTextAmounts,
  unclearTextAmounts,
  type TextAmountContext,
} from "./textAmounts";

const rule = lineQuantityRule({ ingredientId: "a", category: "grønnsak" }, undefined, undefined);
const AUBERGINE: PracticalLine = { displayQuantity: 1, displayUnit: "stk", rule };
const TOMATOES: PracticalLine = {
  displayQuantity: 400,
  displayUnit: "g",
  isMetricInSource: true,
  rule,
};
const LINES = [AUBERGINE, TOMATOES];

const shown = (text: string, scale: number, context: Partial<TextAmountContext> = {}) =>
  scaleTextAmounts(
    text,
    { lines: LINES, ...context },
    { scale, quantities: practicalQuantities(LINES, scale) },
  );
const roles = (text: string, context: Partial<TextAmountContext> = {}) =>
  findTextAmounts(text, { lines: LINES, ...context }).map(({ role }) => role);

describe("notater", () => {
  it("lar alternativet følge linjens valgte mengde", () => {
    const note = "liten, eller 2 små italienske auberginer";
    // 2,6 auberginer blir 3, og da er alternativet 6, ikke 5.
    expect(shown(note, 2.6, { ownLine: 0 })).toBe("liten, eller 6 små italienske auberginer");
    expect(shown(note, 0.5, { ownLine: 0 })).toBe("liten, eller 1 liten italiensk aubergine");
    expect(shown(note, 1, { ownLine: 0 })).toBe(note);
  });

  it("viser ikke kildens antall bokser når retten skaleres, men beholder hva man gjør med væsken", () => {
    expect(shown("1 boks, med væsken", 1, { ownLine: 1 })).toBe("1 boks, med væsken");
    expect(shown("1 boks, med væsken", 3, { ownLine: 1 })).toBe("med væsken");
    expect(shown("1 boks", 2, { ownLine: 1 })).toBe("");
  });

  it("lar pakningens vekt, forhold og vekt per stykk stå", () => {
    for (const note of [
      "vanlig norsk boks, 380 g",
      "ca. ¾ av tomatens vekt",
      "anslått vekt, 195 g per filet",
    ])
      expect(shown(note, 3, { ownLine: 0 })).toBe(note);
    expect(shown("anslått vekt, 300 g til sammen", 2, { ownLine: 0 })).toBe(
      "anslått vekt, 600 g til sammen",
    );
  });

  it("lar begge tallene i et blandingsforhold stå, også når de er like linjens mengde (#1147)", () => {
    const wine: PracticalLine = { displayQuantity: 200, displayUnit: "ml", rule };
    const spoon: PracticalLine = { displayQuantity: 1, displayUnit: "ss", rule };
    for (const text of [
      "eller like mye vann med 1 ss rødvinseddik per 2 dl; tallene gjelder retten med rødvin",
      "eller like mye kraft eller vann med 1 ts rødvinseddik per 0,5 dl",
      "eller like mye vann med 1 ss sitronsaft per dl",
      "eller vann med 1 ss eddik pr. 2 dl",
      "eller vann med 1 ss eddik per ca. 2–3 dl vann",
      "eller vann med 1 ss eddik for hver 2 dl",
    ])
      for (const scale of [0.5, 2, 3])
        for (const line of [wine, spoon]) {
          const lines = [line];
          const scaling = { scale, quantities: practicalQuantities(lines, scale) };
          expect(scaleTextAmounts(text, { lines, ownLine: 0 }, scaling)).toBe(text);
          expect(scaleTextAmounts(text, { lines }, scaling)).toBe(text);
        }
    // Mengden før forholdet følger fortsatt porsjonene.
    expect(shown("Bruk 4 dl vann, med 1 ss eddik per 2 dl vann. Ha i 2 ss olje.", 2)).toBe(
      "Bruk 8 dl vann, med 1 ss eddik per 2 dl vann. Ha i 4 ss olje.",
    );
    // Også uten komma, og når den er linjens egen mengde.
    const text = "2 dl vann med 1 ss eddik per 2 dl vann";
    for (const context of [{ lines: [wine], ownLine: 0 }, { lines: [wine] }, { lines: [spoon] }])
      expect(
        scaleTextAmounts(text, context, {
          scale: 2,
          quantities: practicalQuantities(context.lines, 2),
        }),
      ).toBe("4 dl vann med 1 ss eddik per 2 dl vann");
  });

  it("lar toppede og strøkne mål følge porsjonene, også når linjen er i ml (linsesuppen)", () => {
    const grains: PracticalLine = { displayQuantity: 30, displayUnit: "ml", rule };
    const note = (text: string, scale: number) =>
      scaleTextAmounts(
        text,
        { lines: [grains], ownLine: 0 },
        { scale, quantities: practicalQuantities([grains], scale) },
      );
    expect(note("2 toppede ss", 1)).toBe("2 toppede ss");
    expect(note("2 toppede ss", 2)).toBe("4 toppede ss");
    expect(note("2 toppede ss", 0.5)).toBe("1 toppet ss");
    expect(note("1 strøken ts", 2)).toBe("2 strøkne ts");
    // Blir det så mye at det måles i ml, sier teksten ikke «toppede ml».
    expect(note("2 toppede ss", 10)).toBe("300 ml");
  });

  it("leser «2 gode tomater» som før", () => {
    expect(unclearTextAmounts("2 gode tomater")).toEqual(["2"]);
    expect(unclearTextAmounts("2 toppede ss byggryn")).toEqual([]);
  });
});

describe("steg", () => {
  it("regner om vann og salt, men ikke tid, temperatur, størrelse og utstyr", () => {
    expect(shown("Kok potetene i 1,5 liter vann og 1 ss salt i 15–20 minutter.", 2)).toBe(
      "Kok potetene i 3 liter vann og 2 ss salt i 15–20 minutter.",
    );
    for (const step of [
      "Stek på 175 °C i en form på omtrent 20 × 10 cm.",
      "Legg den i en saktekoker på 3,5 liter.",
      "Form massen til baller på omtrent 1 ss hver.",
      "Ha 355 ml i hver skål.",
      "Skjær tomaten i omtrent 5 skiver.",
    ])
      expect(shown(step, 3)).toBe(step);
  });

  it("regner om det som helles over eller spes på, men ikke størrelsen på utstyr og emner", () => {
    expect(shown("Hell over 5 dl kokende vann.", 2)).toBe("Hell over 10 dl kokende vann.");
    expect(shown("Hell på 2 dl vann.", 2)).toBe("Hell på 4 dl vann.");
    expect(shown("Spe eventuelt på 2 ss kokevann.", 1.5)).toBe("Spe eventuelt på 3 ss kokevann.");
    expect(shown("Kok pastaen i minst 3 liter vann.", 2)).toBe("Kok pastaen i minst 6 liter vann.");
    for (const step of [
      "Bruk ei gryte på minst 3 liter.",
      "Form boller på ca. 1 ss.",
      "Hvil i over 2 timer.",
    ])
      expect(shown(step, 2)).toBe(step);
    // Kan være både en mengde og en størrelse, så testen over oppskriftene skal stoppe.
    expect(roles("Lag deigen klar på 2 dl.")).toEqual(["unknown"]);
    expect(roles("Bruk minst 3 egg.")).toEqual(["unknown"]);
  });

  it("knytter telte deler til ingredienslinjen", () => {
    const garlic: PracticalLine = {
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
      rule,
    };
    const bread: PracticalLine = {
      ...garlic,
      displayQuantity: 4,
      countedUnit: "skive",
      rule,
    };
    const lines = [garlic, bread];
    for (const scale of [0.25, 0.5, 1.25, 2.6]) {
      const quantities = practicalQuantities(lines, scale);
      const [cloves, slices] = quantities.map((chosen) => chosen!.quantity);
      const label = slices === 1 ? "skive" : "skiver";
      expect(
        scaleTextAmounts("Gni 2 fedd hvitløk på 4 skiver.", { lines }, { scale, quantities }),
      ).toBe(`Gni ${quantityNumberText(cloves!, "stk")} fedd hvitløk på ${slices} ${label}.`);
    }
  });

  it("viser den samme mengden som ingredienslinjen", () => {
    expect(shown("Ha i tomatene (400 g).", 2.62)).toBe("Ha i tomatene (1000 g).");
    expect(practicalQuantities(LINES, 2.62)[1]!.quantity).toBe(1000);
  });

  it("følger linjen som er nevnt nærmest, når flere har samme mengde", () => {
    const tablespoon = (quantity: number): PracticalLine => ({
      displayQuantity: quantity,
      displayUnit: "ts",
      rule,
    });
    const names = ["havsalt", "malt pepper", "malt kanel"];
    const lines = names.map(() => tablespoon(1));
    const lineOf = (text: string, stepLines?: number[]) =>
      findTextAmounts(text, { lines, names, ...(stepLines ? { stepLines } : {}) }).map(
        ({ lineIndex }) => lineIndex,
      );
    expect(lineOf("Dryss havsalt (1 ts) og pepper (1 ts) over.")).toEqual([0, 1]);
    expect(lineOf("Bland 1 ts malt pepper og 1 ts malt kanel.")).toEqual([1, 2]);
    // Steget bruker bare kanel, og uten navn i teksten gjelder den første av stegets linjer.
    expect(lineOf("Rør inn 1 ts.", [2])).toEqual([2]);
  });

  it("kjenner igjen en mengde etter «ta vare på» og «legg på»", () => {
    expect(unclearTextAmounts("Ta vare på 1 dl av kokevannet.")).toEqual([]);
    expect(unclearTextAmounts("Smør på 2 ss smør.")).toEqual([]);
    expect(unclearTextAmounts("Velg en laks på 1 kg.")).toEqual(["1 kg"]);
  });

  it("lar tall fra unntakslista stå", () => {
    const step = "Topp med 1 ss stekt løk.";
    expect(shown(step, 3)).toBe("Topp med 3 ss stekt løk.");
    expect(shown(step, 3, { fixedAmounts: ["1 ss stekt løk"] })).toBe(step);
  });

  it("sier fra om et tall ingen regel kjenner, og lar teksten stå", () => {
    expect(roles("Bruk de 7 gjenværende.")).toEqual(["unknown"]);
    expect(shown("Bruk de 7 gjenværende.", 2)).toBe("Bruk de 7 gjenværende.");
  });
});

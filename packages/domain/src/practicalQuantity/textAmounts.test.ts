import { describe, expect, it } from "vitest";
import { practicalQuantities, type PracticalLine } from "./engine";
import { lineQuantityRule } from "./rules";
import { findTextAmounts, scaleTextAmounts, type TextAmountContext } from "./textAmounts";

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

  it("viser aldri antall bokser, men beholder hva man gjør med væsken", () => {
    expect(shown("1 boks, med væsken", 1, { ownLine: 1 })).toBe("med væsken");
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

  it("viser den samme mengden som ingredienslinjen", () => {
    expect(shown("Ha i tomatene (400 g).", 2.62)).toBe("Ha i tomatene (1000 g).");
    expect(practicalQuantities(LINES, 2.62)[1]!.quantity).toBe(1000);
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

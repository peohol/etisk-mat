import { describe, expect, it } from "vitest";
import { parseIngredientName } from "./ingredientNameParser";

describe("parseIngredientName", () => {
  it("stripper mengde + enhet", () => {
    expect(parseIngredientName("800 g poteter")).toBe("poteter");
    expect(parseIngredientName("20 g hvitløk")).toBe("hvitløk");
    expect(parseIngredientName("2 ss olivenolje")).toBe("olivenolje");
    expect(parseIngredientName("5 g salt")).toBe("salt");
  });

  it("rører IKKE basisnavn som ender på -er (ingen entallsnormalisering)", () => {
    // Tidligere bug: et blunt «-er»-strip ga «sukk»/«pepp». Navnene skal stå urørt.
    expect(parseIngredientName("2 ss sukker")).toBe("sukker");
    expect(parseIngredientName("1 ts pepper")).toBe("pepper");
  });

  it("håndterer parenteser, brøk og intervaller", () => {
    expect(parseIngredientName("1 boks (400 g) hakkede tomater")).toBe("hakkede tomater");
    expect(parseIngredientName("1/2 dl rapsolje")).toBe("rapsolje");
    expect(parseIngredientName("2-3 stk gulrot")).toBe("gulrot");
    expect(parseIngredientName("1 ½ dl melk")).toBe("melk");
  });

  it("kutter etterstilt notat og doseringsfraser", () => {
    expect(parseIngredientName("20 g hvitløk, finhakket")).toBe("hvitløk");
    expect(parseIngredientName("salt etter smak")).toBe("salt");
    expect(parseIngredientName("frisk basilikum til pynt")).toBe("frisk basilikum");
  });

  it("returnerer undefined for tomme/innholdsløse linjer", () => {
    expect(parseIngredientName("")).toBeUndefined();
    expect(parseIngredientName("2 ss")).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import {
  chickenFilletNote,
  chickenFilletPortion,
  countsWholeChickenFillets,
  hasChickenFilletWeight,
} from "./chickenFillet";
import { needsEdibleWeightDecision } from "./edibleWeight";
import { RecipeIngredient } from "./recipe";

const counts = (...sourceLines: string[]) =>
  countsWholeChickenFillets({ displayUnit: "stk", sourceLines });

describe("hele kyllingfileter uten oppgitt vekt (#957)", () => {
  it.each([
    "4 skinless boneless chicken breast halves, thinly sliced crosswise",
    "2 boneless, skinless chicken breasts, cut into small pieces",
    "2 chicken breast fillets",
    "4 kyllingfileter",
    "1 hel kyllingfilet, i små biter",
    "3 brystfileter av kylling",
    "4 large chicken breasts",
    "2 boneless and skinless chicken breasts",
    "4 chicken breasts, halved lengthwise",
  ])("«%s» teller hele fileter", (line) => {
    expect(counts(line)).toBe(true);
  });

  it.each([
    "4 small chicken breasts",
    "4 små kyllingfileter",
    "8 chicken breast strips",
    "6 chicken breast tenders",
    "10 kyllingfiletstrimler",
    "6 biter kyllingfilet",
    "2 whole chicken breasts",
    "4 bone-in chicken breasts",
    "2 chicken breasts with skin",
    "2 kyllingbrystfileter med skinn",
    "2 turkey breast fillets",
    "2 kalkunfileter",
    "6 chicken thighs",
    "4 chicken thigh fillets",
    "4 lårfileter av kylling",
    "4 fileter av kyllinglår",
    "1 double chicken breast",
    "1 dobbel kyllingfilet",
    "2 doble kyllingfileter",
    "4 halved chicken breasts",
    "1 halv kyllingfilet",
    "1 chicken",
  ])("«%s» gjør det ikke", (line) => {
    expect(counts(line)).toBe(false);
  });

  it("alle kildelinjene må gjelde hele fileter, og linjen må telle stykker", () => {
    expect(counts()).toBe(false);
    expect(counts("2 chicken breasts", "4 chicken breast strips")).toBe(false);
    const sourceLines = ["600 g kyllingfilet"];
    expect(countsWholeChickenFillets({ displayUnit: "g", sourceLines })).toBe(false);
    const line = { displayUnit: "stk", sourceLines: ["2 chicken breasts"] };
    expect(countsWholeChickenFillets({ ...line, countedUnit: "filet" })).toBe(true);
    expect(countsWholeChickenFillets({ ...line, countedUnit: "pakke" })).toBe(false);
  });

  it("vekten leses bare av raden for rå kyllingfilet", () => {
    const portion = (foodName: string) => chickenFilletPortion({ grams: 195, foodName });
    expect(portion("Kylling, filet, uten skinn, rå")?.grams).toBe(195);
    expect(portion("Kylling, filet, stekt uten fett")).toBeUndefined();
    expect(portion("Kalkun, bryst, filet, uten skinn, rå")).toBeUndefined();
    expect(chickenFilletPortion(undefined)).toBeUndefined();
  });

  it("kjenner igjen vekten regelen gir, og bare den", () => {
    const portion = { grams: 195, foodName: "Kylling, filet, uten skinn, rå" };
    const line: RecipeIngredient = {
      ingredientId: "ing-kyllingfilet",
      displayQuantity: 4,
      displayUnit: "stk",
      canonicalQuantity: 780,
      canonicalUnit: "g",
      optional: false,
      note: "anslått vekt, 195 g per filet; uten skinn",
      sourceLines: ["4 chicken breasts"],
    };
    expect(hasChickenFilletWeight(line, portion)).toBe(true);
    // En gjettet vekt slår ut, også med et notat som ligner.
    expect(hasChickenFilletWeight({ ...line, canonicalQuantity: 600 }, portion)).toBe(false);
    const guessed = { canonicalQuantity: 600, note: "anslått vekt, 150 g per filet" };
    expect(hasChickenFilletWeight({ ...line, ...guessed }, portion)).toBe(false);
    expect(hasChickenFilletWeight({ ...line, note: "uten skinn" }, portion)).toBe(false);
    for (const source of ["4 small chicken breasts", "4 kyllingfileter à 150 g"]) {
      expect(hasChickenFilletWeight({ ...line, sourceLines: [source] }, portion)).toBe(false);
    }
    expect(hasChickenFilletWeight(line, undefined)).toBe(false);
  });

  it("linjen spør ikke etterpå om vekten er med bein", () => {
    const line = RecipeIngredient.parse({
      ingredientId: "ing-kyllingfilet",
      displayQuantity: 4,
      displayUnit: "stk",
      canonicalQuantity: 780,
      canonicalUnit: "g",
      optional: false,
      note: chickenFilletNote(195),
      sourceLines: ["4 chicken breasts"],
    });
    const ingredient = { canonicalName: "Kyllingfilet", category: "kjøtt" as const };
    expect(needsEdibleWeightDecision(line, ingredient)).toBe(false);
  });
});

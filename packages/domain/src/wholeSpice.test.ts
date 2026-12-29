import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "./recipe";
import { isWholeSpiceRemovedBeforeServing } from "./wholeSpice";

const isWholeSpice = (canonicalName: string, line: Partial<RecipeIngredient> = {}) =>
  isWholeSpiceRemovedBeforeServing({ canonicalName }, { displayUnit: "stk", ...line });

describe("hele krydder som tas ut før servering", () => {
  it.each([
    "Laurbærblad",
    "laurbaerblad",
    "Kanelstang",
    "Kanelstenger",
    "Stjerneanis",
    "Nellik",
    "Kardemommekapsler",
    "Vaniljestang",
  ])("%s kjennes igjen på navnet", (name) => {
    expect(isWholeSpice(name)).toBe(true);
  });

  it("leser slug som reserve", () => {
    const line = { displayUnit: "stk" } as const;
    expect(
      isWholeSpiceRemovedBeforeServing({ canonicalName: "Bay leaf", slug: "laurbaerblad" }, line),
    ).toBe(true);
  });

  it.each(["Basilikum", "Dill", "Persille", "Koriander", "Kanel", "Vaniljeekstrakt", "Pepper"])(
    "%s er ikke et helt krydder når linjen ikke sier det",
    (name) => {
      expect(isWholeSpice(name)).toBe(false);
    },
  );

  it.each<[string, Partial<RecipeIngredient>]>([
    // Linjene i ris med tofu (#933)
    ["Pepper", { countedUnit: "pepperkorn", form: "hele", sourceLines: ["4 peppercorns"] }],
    ["Kanel", { countedUnit: "bit", sourceLines: ["1-inch piece cinnamon stick"] }],
    // Bare den ene av dem sier det
    ["Pepper, sort", { countedUnit: "pepperkorn" }],
    ["Kanel", { countedUnit: "stang" }],
    ["Kanel", { sourceLines: ["1 kanelstang"] }],
    ["Kardemomme", { sourceLines: ["3 green cardamom pods"] }],
  ])("%s kjennes igjen på linjen %j", (name, line) => {
    expect(isWholeSpice(name, line)).toBe(true);
  });

  it.each<[string, Partial<RecipeIngredient>]>([
    ["Pepper", { displayUnit: "ts", sourceLines: ["½ tsp pepper"] }],
    ["Pepper", { displayUnit: "ts", sourceLines: ["1 tsp peppercorns"] }],
    ["Pepper", { countedUnit: "pepperkorn", form: "knust" }],
    ["Pepper", { countedUnit: "pepperkorn", form: "nykvernet" }],
    ["Pepper", { countedUnit: "pepperkorn", form: "grovknust" }],
    ["Pepper", { sourceLines: ["10 pepperkorn, grovmalt"] }],
    ["Kanel", { sourceLines: ["2 sticks cinnamon, grated"] }],
    ["Kanel", { countedUnit: "stang", form: "finrevet" }],
    ["Kardemomme", { sourceLines: ["5 cardamom pods, seeds only"] }],
    ["Kardemomme", { countedUnit: "kapsel", note: "bare frøene" }],
    ["Pepper", { sourceLines: ["10 black peppercorns, coarsely ground"] }],
    ["Pepper", { sourceLines: ["4 peppercorns", "1 dash pepper"] }],
    ["Kanel", { sourceLines: ["1 pinch cinnamon"] }],
    ["Basilikum", { countedUnit: "blad", sourceLines: ["8–12 fresh basil leaves"] }],
    // Krydderet hører til en annen linje
    ["Løk", { sourceLines: ["1 onion studded with 4 peppercorns"] }],
    ["Hvitløk", { countedUnit: "fedd", sourceLines: ["2 cloves garlic"] }],
  ])("%s er ikke et helt krydder på linjen %j", (name, line) => {
    expect(isWholeSpice(name, line)).toBe(false);
  });
});

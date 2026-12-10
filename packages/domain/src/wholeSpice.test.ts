import { describe, expect, it } from "vitest";
import { isWholeSpiceRemovedBeforeServing } from "./wholeSpice";

describe("hele krydder som tas ut før servering", () => {
  it("kjenner igjen hele krydder i navn og slug, også i flertall", () => {
    for (const name of [
      "Laurbærblad",
      "laurbaerblad",
      "Kanelstang",
      "Kanelstenger",
      "Stjerneanis",
      "Nellik",
      "Kardemommekapsler",
      "Vaniljestang",
    ]) {
      expect(isWholeSpiceRemovedBeforeServing(name), name).toBe(true);
    }
  });

  it("ferske urter og malt krydder er ikke hele krydder", () => {
    for (const name of [
      "Basilikum",
      "Dill",
      "Persille",
      "Koriander",
      "Kanel",
      "Vaniljeekstrakt",
      "Pepper",
    ]) {
      expect(isWholeSpiceRemovedBeforeServing(name), name).toBe(false);
    }
    expect(isWholeSpiceRemovedBeforeServing(undefined, null)).toBe(false);
  });
});

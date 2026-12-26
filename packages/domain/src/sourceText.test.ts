import { describe, expect, it } from "vitest";
import { isQuotedFromSource, textsWithNumbersNotInSource } from "./sourceText";

describe("isQuotedFromSource", () => {
  it("ser bort fra merking og tegnsetting, men krever kildens ord", () => {
    expect(isQuotedFromSource("Serves 4", "<p>Serves: <b>4</b></p>")).toBe(true);
    expect(isQuotedFromSource("Serves 4", "Serves 40")).toBe(false);
    expect(isQuotedFromSource("…", "Serves 4")).toBe(false);
  });
});

describe("textsWithNumbersNotInSource (#689)", () => {
  it.each([
    ["1½ cups yogurt", "{{frac|1|1|2}} cups yogurt"],
    ["½ tsp salt", "&frac12; tsp salt"],
    ["½ tsp salt", "&#189; tsp salt"],
    ["½ tsp salt", "&#xBD; tsp salt"],
    ["1/2 tsp salt", "½ tsp salt"],
    ["3 eggs", "Three [[Cookbook:Egg|eggs]]"],
    ["Bake at 350°F (175°C)", "Bake at {{convert|350|F|175}}"],
    ["Salt to taste", "Salt"],
  ])("godtar «%s» fra «%s»", (text, source) => {
    expect(textsWithNumbersNotInSource([text], source)).toEqual([]);
  });

  it("finner linjen med et tall kilden ikke har", () => {
    const texts = ["2 eggs", "Simmer for 35 minutes"];
    expect(textsWithNumbersNotInSource(texts, "2 eggs. Simmer until done.")).toEqual([texts[1]]);
  });
});

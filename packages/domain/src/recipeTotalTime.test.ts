import { describe, expect, it } from "vitest";
import type { Recipe } from "./recipe";
import { unsupportedTotalTimeReason, withSourceTotalTime } from "./recipeTotalTime";

const steps = ["Simmer for 20 minutes."];

describe("unsupportedTotalTimeReason (#689)", () => {
  it.each([
    [60, "Time = 1 hour", "| Time = 1 hour |"],
    // Høyeste verdi i et intervall, som for mengder (#616).
    [15, "time=10–15 minutes", "|time=10–15 minutes|"],
    [50, "Tid: ca. 50 minutter", "4 porsjoner. Tid: ca. 50 minutter."],
    // 10 + 25 = 35.
    [35, "Prep: 10 min. Cook: 25 min.", "<li>Prep: 10 min.</li><li>Cook: 25 min.</li>"],
  ])("godtar %s minutter når kilden sier «%s»", (totalTimeMinutes, totalTimeText, source) => {
    expect(
      unsupportedTotalTimeReason({ totalTimeMinutes, totalTimeText, steps }, source),
    ).toBeNull();
  });

  it("godtar at tiden er utelatt", () => {
    expect(unsupportedTotalTimeReason({ steps }, "Ingen opplysning")).toBeNull();
  });

  it.each([
    ["uten kildetekst", undefined, "Time: 30 minutes", "krever"],
    ["med en tekst kilden ikke har", "Time: 30 minutes", "Serves 4", "ikke ordrett"],
    ["med et annet tall", "Time: 40 minutes", "Time: 40 minutes", "oppgir ikke den tiden"],
  ])("avviser 30 minutter %s", (_case, totalTimeText, source, expected) => {
    expect(
      unsupportedTotalTimeReason({ totalTimeMinutes: 30, totalTimeText, steps }, source),
    ).toContain(expected);
  });

  it("avviser tiden for ett trinn som samlet tid", () => {
    const extract = { totalTimeMinutes: 20, totalTimeText: "Simmer for 20 minutes", steps };
    expect(unsupportedTotalTimeReason(extract, "1. Simmer for 20 minutes.")).toContain("trinn");
  });
});

describe("withSourceTotalTime (#689)", () => {
  const recipe = { title: "Tabbouleh", totalTimeMinutes: 30 } as Recipe;

  it("bruker uthentingens tid og fjerner en tid modellen har skrevet selv", () => {
    expect(withSourceTotalTime(recipe, { totalTimeMinutes: 45 }).totalTimeMinutes).toBe(45);
    expect("totalTimeMinutes" in withSourceTotalTime(recipe, {})).toBe(false);
  });
});

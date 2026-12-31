import { describe, expect, it } from "vitest";
import {
  isStatedDuration,
  statedDurations,
  temperaturesNotInCelsius,
  timesAndTemperaturesNotIn,
} from "./timeAndTemperature";

describe("statedDurations (#689)", () => {
  it.each([
    ["Time = 1 hour", 60, 60],
    ["time=10–15 minutes", 10, 15],
    ["10 to 15 minutes", 10, 15],
    ["1 hour 30 minutes", 90, 90],
    ["1 time og 30 minutter", 90, 90],
    ["1½ hours", 90, 90],
    ["1 1/2 hours", 90, 90],
    ["one and a half hours", 90, 90],
    ["an hour and a half", 90, 90],
    ["halvannen time", 90, 90],
    ["half an hour", 30, 30],
    ["en halv time", 30, 30],
    ["to og en halv time", 150, 150],
    ["et kvarter", 15, 15],
    ["After five minutes, stir", 5, 5],
    ["la den hvile i to timer", 120, 120],
    ["i en time", 60, 60],
    ["for an hour", 60, 60],
    ["a 10-minute rest", 10, 10],
    ["30 sekunder", 0.5, 0.5],
    ["2 døgn", 2880, 2880],
    ["Keep simmering for 5–10 more minutes", 5, 10],
    ["another 5 minutes", 5, 5],
    ["5 additional minutes", 5, 5],
    ["an additional 10 minutes", 10, 10],
    ["an extra hour", 60, 60],
    ["Simmer for another hour", 60, 60],
    ["5 minutter til", 5, 5],
    ["5 ekstra minutter", 5, 5],
    ["en hel time", 60, 60],
    ["to hele timer", 120, 120],
  ])("«%s» er %s–%s minutter", (text, low, high) => {
    const durations = statedDurations(text);
    expect(durations).toHaveLength(1);
    expect(durations[0]!.low).toBeCloseTo(low);
    expect(durations[0]!.high).toBeCloseTo(high);
  });

  it.each([
    "one at a time",
    "Stir one more time",
    "2 more times",
    "2 more tablespoons",
    "for a few more minutes",
    "a couple of minutes",
    "et par minutter",
    "a few minutes",
    "every minute or so",
    "Set a timer",
    "1 t salt",
    "Cook over medium heat",
    "La stå over natten",
  ])("«%s» oppgir ingen tid", (text) => {
    expect(statedDurations(text)).toEqual([]);
  });

  it("holder to ulike tider fra hverandre", () => {
    const minutes = statedDurations("Prep: 10 minutes, cook: 1 hour").map(({ high }) => high);
    expect(minutes).toEqual([10, 60]);
  });
});

describe("timesAndTemperaturesNotIn (#689)", () => {
  // Regnet for hånd: 375 °F = 190,6 °C, 350 °F = 176,7 °C, 400 °F = 204,4 °C.
  it.each([
    ["Varm oljen til 190 °C.", "Heat oil to 375°F"],
    ["Stek på 175 °C i 60 minutter.", "Preheat to 350°F. Bake for 1 hour."],
    ["Stek på 200 grader.", "Bake at 400 degrees"],
    ["Stek på 180–200 °C.", "Bake at 180–200 °C"],
    ["Kok i 20–30 minutter.", "Simmer, 20–30 minutes."],
    ["La hvile i 90 minutter.", "Rest for an hour and a half"],
    ["Kok til linsene er møre.", "Simmer for 20 minutes"],
    ["La gryten småkoke i 5–10 minutter til.", "Keep simmering for 5–10 more minutes."],
  ])("godtar «%s» når kilden sier «%s»", (text, source) => {
    expect(timesAndTemperaturesNotIn([text], [source])).toEqual([]);
  });

  it.each([
    ["Kok i 15 minutter.", "Cook until tender", "15 minutter"],
    ["Kok i 25 minutter.", "Simmer, 20–30 minutes.", "25 minutter"],
    ["Stek på 200 °C.", "Bake in a hot oven", "200 °C"],
    ["Stek på 200 °C.", "Preheat to 350°F", "200 °C"],
    ["Stek på 350 °C.", "Preheat to 350°F", "350 °C"],
  ])("finner det oppdiktede tallet i «%s» når kilden sier «%s»", (text, source, invented) => {
    expect(timesAndTemperaturesNotIn([text], [source])).toEqual([invented]);
  });
});

describe("summen av kildens egne tider (ADR 20261231-h4rj)", () => {
  const source = [
    "Cover and simmer for 10–12 minutes.",
    "Add broccoli, simmer 8–10 minutes.",
    "Rest 5 minutes.",
  ];

  it("godtar en sum av steg etter hverandre når setningen sier at den er det", () => {
    // 10 + 8 = 18 og 12 + 10 = 22, regnet for hånd.
    expect(
      timesAndTemperaturesNotIn(["Gryten trenger 18–22 minutter til sammen."], source, [source]),
    ).toEqual([]);
    expect(timesAndTemperaturesNotIn(["Det er 23–27 minutter igjen."], source, [source])).toEqual(
      [],
    );
    expect(
      timesAndTemperaturesNotIn(["Retten trenger totalt 23–27 minutter."], source, [source]),
    ).toEqual([]);
  });

  it("avviser summen uten slike ord, en annen sum og steg som ikke følger etter hverandre", () => {
    const wrong = (text: string) => timesAndTemperaturesNotIn([text], source, [source]);
    expect(wrong("La det småkoke i 18–22 minutter.")).toHaveLength(1);
    expect(wrong("Kok opp igjen, og la det småkoke i 18–22 minutter.")).toHaveLength(1);
    expect(
      wrong("Kok opp, og la det småkoke i 18–22 minutter, til det tykner igjen."),
    ).toHaveLength(1);
    expect(wrong("La det småkoke i 18–22 minutter. Tell til sammen seks boller.")).toHaveLength(1);
    expect(wrong("Gryten trenger 20 minutter til sammen.")).toHaveLength(1);
    expect(wrong("Gryten trenger 15–17 minutter til sammen.")).toHaveLength(1);
  });

  it("teller ikke samme steg to ganger når både kilden og uttrekket av den er med", () => {
    const raw = "Simmer for 10 minutes.";
    const extracted = "La det småkoke i 10 minutter.";
    const check = (accounts: string[][]) =>
      timesAndTemperaturesNotIn(
        ["Det trenger 20 minutter til sammen."],
        [raw, extracted],
        accounts,
      );
    expect(check([[raw], [extracted]])).toHaveLength(1);
    expect(check([])).toHaveLength(1);
  });
});

describe("gassmerke", () => {
  // Fasit: tabellen i https://en.wikipedia.org/wiki/Gas_mark, avlest for hånd (celsius er avrundet der).
  it.each([
    ["¼", "110 °C"],
    ["1/2", "120 °C"],
    ["1", "140 °C"],
    ["2", "150 °C"],
    ["3", "160 °C"],
    ["4", "180 °C"],
    ["5", "190 °C"],
    ["6", "200 °C"],
    ["7", "220 °C"],
    ["8", "230 °C"],
  ])("gas mark %s er %s", (mark, celsius) => {
    expect(
      timesAndTemperaturesNotIn([`Stek på ${celsius}.`], [`Bake at gas mark ${mark}.`]),
    ).toEqual([]);
  });

  it("leser intervaller og andre skrivemåter", () => {
    const texts = ["Stek på 180–190 °C."];
    expect(timesAndTemperaturesNotIn(texts, ["Bake at Gas Mark 4–5"])).toEqual([]);
    expect(timesAndTemperaturesNotIn(["Stek på 200 °C."], ["Set to regulo 6"])).toEqual([]);
  });

  it("avviser en annen temperatur enn gassmerket gir", () => {
    const source = ["Preheat the oven to gas mark 4."];
    expect(timesAndTemperaturesNotIn(["Stek på 200 °C."], source)).toEqual(["200 °C"]);
    expect(timesAndTemperaturesNotIn(["Stek på 4 °C."], source)).toEqual(["4 °C"]);
  });

  it("leser ikke gass uten merke som en temperatur", () => {
    expect(
      timesAndTemperaturesNotIn(["Stek på 180 °C."], ["Turn on the gas 4 min before"]),
    ).toEqual(["180 °C"]);
  });
});

describe("temperaturesNotInCelsius", () => {
  it("finner gassmerke og Fahrenheit, men ikke celsius eller grader uten skala", () => {
    expect(
      temperaturesNotInCelsius([
        "Forvarm ovnen til middels varme (gassmerke 4).",
        "Stek på 350 °F.",
        "Stek på 180 °C, eller 200 grader uten varmluft.",
      ]),
    ).toEqual(["gassmerke 4", "350 °F"]);
  });
});

describe("isStatedDuration (#689)", () => {
  it("godtar en nedtelling teksten oppgir, også innenfor et intervall", () => {
    expect(isStatedDuration(1800, ["Bløtlegg i 30 minutter"])).toBe(true);
    expect(isStatedDuration(1500, ["Småkok i 20–30 minutter"])).toBe(true);
  });

  it("avviser en anslått nedtelling", () => {
    expect(isStatedDuration(900, ["Kok til de er møre"])).toBe(false);
    expect(isStatedDuration(2400, ["Småkok i 20–30 minutter"])).toBe(false);
  });
});

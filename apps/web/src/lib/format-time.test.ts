import { describe, expect, it } from "vitest";
import type { RecipeMenuFacts } from "@etisk-mat/domain";
import { planningFacts, roundedRange, timeLabel } from "./format-time";

const facts: RecipeMenuFacts = {
  mainIngredientIds: ["ing-kikerter"],
  time: {
    activeMinutes: { low: 24, high: 38 },
    totalMinutes: { low: 80, high: 115 },
    advanceMinutes: 720,
    basis: "Bløtlegging over natten, koking i halvannen time.",
  },
  difficulty: { level: "middels", reason: "Sausen kan skille seg." },
  cuisine: "sorasiatisk",
  leftover: { suitable: true, freezable: null, reason: "Gryter holder seg godt." },
  confidence: 0.5,
};

describe("roundedRange", () => {
  it.each([
    [{ low: 22, high: 28 }, "20–30 min"],
    [{ low: 9, high: 16 }, "5–20 min"],
    [{ low: 3, high: 5 }, "5 min"],
    [{ low: 58, high: 68 }, "55–70 min"],
    [{ low: 190, high: 265 }, "3–4,5 timer"],
    [{ low: 20, high: 95 }, "20 min–2 timer"],
  ])("runder av utover: %o → %s", (range, text) => expect(roundedRange(range)).toBe(text));
});

describe("timeLabel", () => {
  it("merker et anslag, viser forberedelsen og lar anslaget gå foran kildens tid", () => {
    expect(timeLabel({ totalTimeMinutes: 30, menuFacts: facts })).toBe(
      "1–2 timer + 12 timer i forveien (anslått)",
    );
  });

  it("viser kildens tid uendret uten anslag, og ingenting når tiden er ukjent", () => {
    expect(timeLabel({ totalTimeMinutes: 25 })).toBe("25 min");
    expect(timeLabel({ totalTimeMinutes: 25, menuFacts: { ...facts, time: null } })).toBe("25 min");
    expect(timeLabel({ menuFacts: { ...facts, time: null } })).toBeNull();
  });
});

describe("planningFacts", () => {
  it("er tom til retten er vurdert", () => {
    expect(planningFacts({ totalTimeMinutes: 25 })).toEqual([]);
  });

  it("viser kildens tid ved siden av anslaget", () => {
    expect(planningFacts({ totalTimeMinutes: 30, menuFacts: facts })).toEqual([
      {
        label: "Tid",
        text: "1–2 timer i alt (anslått). Du er opptatt i 20–40 min. I tillegg 12 timer i forveien, uten tilsyn. Kilden oppgir 30 min.",
      },
      { label: "Vanskelighet", text: "Middels. Sausen kan skille seg." },
      { label: "Rester", text: "Egner seg som rest." },
      { label: "Kjøkken", text: "Sørasiatisk" },
    ]);
  });

  it("sier ukjent om det som mangler, aldri nei", () => {
    const unknown = {
      ...facts,
      time: null,
      difficulty: null,
      cuisine: null,
      leftover: { suitable: null, freezable: null, reason: "Kilden sier ikke noe." },
    };
    expect(planningFacts({ menuFacts: unknown })).toEqual([
      { label: "Tid", text: "Ukjent" },
      { label: "Vanskelighet", text: "Ukjent" },
      { label: "Rester", text: "Ukjent" },
    ]);
  });
});

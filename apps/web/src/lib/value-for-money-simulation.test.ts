import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VALUE_FOR_MONEY_PARAMETERS } from "@etisk-mat/scoring";
import {
  median,
  overturnedPairs,
  parameterText,
  pointsForDoubling,
  priceInfluence,
  rankCorrelation,
  ranks,
  type SimulatedRecipe,
} from "./value-for-money-simulation";

const recipe = (title: string, ethics: number, nok: number): SimulatedRecipe => ({
  title,
  nok,
  nokLow: nok,
  nokHigh: nok,
  ethics,
  confidence: 0.5,
  health: 50,
  kcal: null,
  diet: null,
  servingsUncertain: false,
});
const parameters = { ethicsWeight: 0.5, midpointNok: 40, steepness: 2 };

describe("simuleringen av «Mest for pengene»", () => {
  const list = [recipe("B", 60, 10), recipe("A", 60, 20), recipe("C", 90, 80)];

  it("gir plasser med tittelen som avgjør ved likhet", () => {
    const rank = ranks(list, ({ ethics }) => ethics);
    expect([...rank].map(([{ title }, place]) => `${place} ${title}`)).toEqual([
      "1 C",
      "2 A",
      "3 B",
    ]);
  });

  it("rangkorrelasjonen er 1 for samme og −1 for motsatt rekkefølge", () => {
    const up = ranks(list, ({ nok }) => nok);
    expect(rankCorrelation(up, up)).toBe(1);
    expect(
      rankCorrelation(
        up,
        ranks(list, ({ nok }) => -nok),
      ),
    ).toBe(-1);
  });

  it("prisen avgjør alt når etikken er lik, og ingenting når prisen er lik", () => {
    expect(priceInfluence([recipe("A", 60, 5), recipe("B", 60, 50)], parameters)).toBeCloseTo(
      1,
      10,
    );
    expect(priceInfluence([recipe("A", 60, 5), recipe("B", 80, 5)], parameters)).toBeCloseTo(0, 10);
  });

  it("regner byttekursen fra prisskårene", () => {
    // 20 kr gir 80 og 40 kr gir 50. Med lik vekt må etikken være 80/50 = 1,6 ganger så høy: 70 → 112, altså 42 til.
    expect(pointsForDoubling(20, parameters)).toBeCloseTo(42, 10);
  });

  it("teller par der tydelig bedre etikk havner lavest", () => {
    expect(overturnedPairs(ranks(list, ({ nok }) => -nok))).toEqual({ overturned: 2, pairs: 2 });
    expect(overturnedPairs(ranks(list, ({ ethics }) => ethics)).overturned).toBe(0);
  });

  it("medianen er midten, eller snittet av de to midterste", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it("den lagrede rapporten gjelder de valgte parameterne", () => {
    const report = readFileSync(
      path.resolve(__dirname, "../../../../docs/scoring/value-for-money-simulation.md"),
      "utf8",
    );
    expect(report).toContain(`**${parameterText(VALUE_FOR_MONEY_PARAMETERS)}**`);
  });
});

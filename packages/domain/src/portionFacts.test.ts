import { describe, expect, it } from "vitest";
import { PortionDecision } from "./recipePortions";
import { portionDecisionProblem, portionFacts } from "./portionFacts";
import type { Recipe } from "./recipe";
import { differsFromSource, withPortionDecision } from "./recipeServings";

/** En middag som er et helt måltid. Rammen for middag er 400–800 kcal (docs/scoring/portion-reference-1.0.0.md). */
const dinner = (servings: number, source: object = { servings }): Recipe =>
  ({
    servings,
    ingredients: [{ ingredientId: "a" }],
    categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: [] },
    portions: { source },
  }) as unknown as Recipe;

const TOTAL_KCAL = 2400;
const check = (recipe: Recipe, review: object, may = true, total: number | null = TOTAL_KCAL) => {
  const decision = PortionDecision.parse({
    review: { reason: "Vanlig middag.", certainty: "høy", ...review },
    completeFor: ["middag"],
  });
  const after = withPortionDecision(recipe, decision);
  const numbers = {
    energyPerServingKcal: total === null ? null : total / after.servings,
    ingredientContributions: [{ nutrients: {} }],
  };
  return portionDecisionProblem(after, portionFacts(after, numbers, new Map(), 0), may);
};

describe("en agents vurdering av porsjonen", () => {
  it("godtar kildens antall når porsjonen er vanlig", () => {
    // 2400 / 4 = 600 kcal
    expect(check(dinner(4), { servings: 4 })).toBeNull();
  });

  it("lar kildens antall stå når det er innenfor", () => {
    expect(check(dinner(4), { servings: 5 })).toContain("skal beholdes");
  });

  it("godtar et annet antall bare når kildens er utenfor, og agentene har lov", () => {
    // 2400 / 2 = 1200 kcal
    expect(check(dinner(2), { servings: 4 })).toBeNull();
    expect(check(dinner(2), { servings: 4 }, false)).toContain("ikke lov");
  });

  it("krever at hvert avvik er godtatt ved navn, og bare de som finnes", () => {
    const accepted = { signals: ["mye energi"], reason: "Festmat." };
    expect(check(dinner(2), { servings: 2 })).toContain("mer energi");
    expect(check(dinner(2), { servings: 2, accepted })).toBeNull();
    expect(check(dinner(4), { servings: 4, accepted })).toContain("mye energi");
  });

  it("velger fritt når kilden ikke oppgir personer, men må fortsatt treffe rammen", () => {
    const estimate = { ...dinner(2, {}), servingsNotInSource: true as const };
    expect(check(estimate, { servings: 4 }, false)).toBeNull();
    expect(check(estimate, { servings: 1 }, false)).toContain("mer energi");
  });

  it("tar antallet for kildens når det verken er merket som anslag eller har kildens ord", () => {
    const { portions: _portions, ...old } = dinner(2);
    for (const recipe of [old, dinner(2, {})]) {
      expect(check(recipe, { servings: 4 }, false)).toContain("ikke lov");
      expect(check(recipe, { servings: 4 }, false, null)).toContain("For lite av energien");
    }
    const accepted = { signals: ["mye energi"], reason: "Festmat." };
    const kept = { review: { servings: 2, reason: "Test.", certainty: "høy" as const, accepted } };
    const after = withPortionDecision(old, PortionDecision.parse(kept));
    expect(after.portions?.source).toEqual({ servings: 2 });
    expect(after.servingsNotInSource).toBeUndefined();
  });

  it("holder på midten av kildens intervall når den gir en vanlig porsjon", () => {
    // Midten av 4–6 er 5: 2400 / 5 = 480 kcal. Midten av 1–3 er 2: 1200 kcal, og 3 gir 800.
    const between = (min: number, max: number) => dinner((min + max) / 2, { range: { min, max } });
    expect(check(between(4, 6), { servings: 5 }, false)).toBeNull();
    expect(check(between(4, 6), { servings: 4 }, false)).toContain("skal beholdes");
    expect(check(between(1, 3), { servings: 3 }, false)).toBeNull();
    expect(check(between(1, 3), { servings: 4 }, false)).toContain("ikke lov");
  });

  it("holder på kildens antall når energien ikke er kjent", () => {
    expect(check(dinner(2), { servings: 2 }, true, null)).toBeNull();
    expect(check(dinner(2), { servings: 4 }, true, null)).toContain("For lite av energien");
  });

  it("ser et antall i kildens intervall som kildens", () => {
    const range = { min: 4, max: 6 };
    expect(differsFromSource(4, { range })).toBe(false);
    expect(differsFromSource(7, { range })).toBe(true);
    expect(differsFromSource(7, {})).toBe(false);
  });
});

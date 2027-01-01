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
    expect(check(dinner(2, {}), { servings: 4 }, false)).toBeNull();
    expect(check(dinner(2, {}), { servings: 1 }, false)).toContain("mer energi");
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

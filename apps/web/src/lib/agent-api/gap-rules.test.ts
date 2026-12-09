import { describe, expect, it } from "vitest";
import type { Clarification, ClarificationScope } from "@etisk-mat/domain";
import { ruleAllowsEnvironmentHole } from "./gap-rules";

function herbRule(scope: ClarificationScope, grants?: ["fill_environment_hole"]): Clarification {
  return {
    id: "2ee2b97e-0000-4000-8000-000000000001",
    status: "decided",
    title: "Hvilket klimaavtrykk skal ferske urter ha?",
    question: "Ferske urter mangler klimatall.",
    background: "",
    recommendation: "",
    options: [
      {
        label: "Andre grønnsaker",
        consequence: "Bruk andre grønnsaker.",
        ...(grants ? { grants } : {}),
      },
      { label: "La hullet stå", consequence: "Hullet står." },
    ],
    recommendedOption: 0,
    scope,
    taskIds: [],
    raisedBy: "koordinator",
    raisedAt: "2026-12-09T14:00:00.000Z",
    answer: "Andre grønnsaker.",
    chosenOption: 0,
    decidedBy: "Peder",
    decidedAt: "2026-12-09T14:10:00.000Z",
    closedNote: null,
    closedAt: null,
    updatedAt: "2026-12-09T14:10:00.000Z",
  };
}

const DILL = { ingredientId: "ing-mvt-dill", slug: "dill", category: "annet" };

describe("regel som gir lov til å fylle et ærlig miljøhull", () => {
  it("gir lov når valgt svar har tillatelsen og virkeområdet treffer", () => {
    const rule = herbRule({ ingredients: ["dill"], dimensions: ["environment"] }, [
      "fill_environment_hole",
    ]);
    expect(ruleAllowsEnvironmentHole([rule], DILL)).toBe(true);
  });

  it("gir ikke lov uten eksplisitt tillatelse på valgt svar", () => {
    const rule = herbRule({ ingredients: ["dill"], dimensions: ["environment"] });
    expect(ruleAllowsEnvironmentHole([rule], DILL)).toBe(false);
  });

  it("gir ikke lov når regelen er avgrenset til en annen oppgavetype", () => {
    const rule = herbRule(
      { ingredients: ["dill"], dimensions: ["environment"], taskKinds: ["review_ingredient"] },
      ["fill_environment_hole"],
    );
    expect(ruleAllowsEnvironmentHole([rule], DILL)).toBe(false);
  });
});

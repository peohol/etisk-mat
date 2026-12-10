import { describe, expect, it } from "vitest";
import type { Clarification, ClarificationGrant, ClarificationScope } from "@etisk-mat/domain";
import {
  ruleAllowsDrainedFraction,
  ruleAllowsEnvironmentHole,
  ruleAllowsForeignDairyProxy,
  ruleAllowsWaterDensity,
} from "./gap-rules";

function herbRule(scope: ClarificationScope, grants?: [ClarificationGrant]): Clarification {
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

describe("regel som gir lov til å regne en væske som vann", () => {
  const VANILLA = {
    ingredientId: "ing-vaniljeekstrakt",
    slug: "vaniljeekstrakt",
    category: "annet",
  };

  it("gir lov bare med eksplisitt tillatelse og for ingrediensen i virkeområdet", () => {
    const granted = herbRule({ ingredients: ["vaniljeekstrakt"] }, ["assume_water_density"]);
    expect(ruleAllowsWaterDensity([granted], VANILLA)).toBe(true);
    expect(ruleAllowsWaterDensity([granted], DILL)).toBe(false);
    expect(ruleAllowsWaterDensity([herbRule({ ingredients: ["vaniljeekstrakt"] })], VANILLA)).toBe(
      false,
    );
  });

  it("en tillatelse til et annet formål gir ikke lov", () => {
    const other = herbRule({ ingredients: ["vaniljeekstrakt"] }, ["fill_environment_hole"]);
    expect(ruleAllowsWaterDensity([other], VANILLA)).toBe(false);
  });

  it("en regel avgrenset til klima gjelder ikke pris", () => {
    const environment = herbRule(
      { ingredients: ["vaniljeekstrakt"], dimensions: ["environment"] },
      ["assume_water_density"],
    );
    expect(ruleAllowsWaterDensity([environment], VANILLA)).toBe(false);
  });
});

describe("regel som gir importert meieri norsk melkeku som stedfortreder", () => {
  const PARMESAN = { ingredientId: "ing-mvt-parmesan", slug: "parmesan", category: "meieri" };
  const scope: ClarificationScope = { categories: ["meieri"], dimensions: ["welfare"] };

  it("gir lov for hele kategorien når valgt svar har tillatelsen", () => {
    expect(ruleAllowsForeignDairyProxy([herbRule(scope, ["foreign_dairy_proxy"])], PARMESAN)).toBe(
      true,
    );
  });

  it("gir ikke lov uten tillatelse, med en annen tillatelse eller utenfor kategorien", () => {
    expect(ruleAllowsForeignDairyProxy([herbRule(scope)], PARMESAN)).toBe(false);
    expect(
      ruleAllowsForeignDairyProxy([herbRule(scope, ["fill_environment_hole"])], PARMESAN),
    ).toBe(false);
    expect(ruleAllowsForeignDairyProxy([herbRule(scope, ["foreign_dairy_proxy"])], DILL)).toBe(
      false,
    );
  });

  it("en regel avgrenset til klima gjelder ikke dyrevelferd", () => {
    const environment = herbRule({ categories: ["meieri"], dimensions: ["environment"] }, [
      "foreign_dairy_proxy",
    ]);
    expect(ruleAllowsForeignDairyProxy([environment], PARMESAN)).toBe(false);
  });
});

describe("regel som gir lov til å anslå avrent vekt", () => {
  const OLIVES = { ingredientId: "ing-mvt-oliven", slug: "oliven", category: "grønnsak" };
  const scope: ClarificationScope = { ingredients: ["oliven"], dimensions: ["price"] };

  it("gir lov bare med tillatelsen og for ingrediensen i virkeområdet", () => {
    expect(ruleAllowsDrainedFraction([herbRule(scope, ["drained_fraction"])], OLIVES)).toBe(true);
    expect(ruleAllowsDrainedFraction([herbRule(scope)], OLIVES)).toBe(false);
    expect(ruleAllowsDrainedFraction([herbRule(scope, ["drained_fraction"])], DILL)).toBe(false);
  });
});

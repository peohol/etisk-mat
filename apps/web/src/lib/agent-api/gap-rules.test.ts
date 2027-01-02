import { describe, expect, it } from "vitest";
import type { Clarification, ClarificationGrant, ClarificationScope } from "@etisk-mat/domain";
import {
  ruleAllowsCountedLineWithoutWeight,
  ruleAllowsDrainedFraction,
  ruleAllowsEnvironmentHole,
  ruleAllowsForeignDairyProxy,
  ruleAllowsNotApplicable,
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

describe("regler om hele krydder og «ikke aktuelt» (ADR 0190 pkt. 8–9)", () => {
  const BAY = {
    ingredientId: "ing-mvt-laurbaerblad",
    slug: "laurbaerblad",
    category: "krydder_urter",
  };
  const VANILLA = {
    ingredientId: "ing-vaniljeekstrakt",
    slug: "vaniljeekstrakt",
    category: "sauser_smakstilsetninger",
  };

  it("helt krydder i stykk slipper vekt bare i kategorien regelen gjelder", () => {
    const rule = herbRule({ categories: ["krydder_urter"] }, ["counted_spice_without_weight"]);
    const spice = { ...BAY, uncounted: "whole_spice" as const };
    expect(ruleAllowsCountedLineWithoutWeight([rule], spice)).toBe(true);
    expect(
      ruleAllowsCountedLineWithoutWeight([rule], { ...DILL, uncounted: "whole_spice" as const }),
    ).toBe(false);
    // Telte ferske urter i samme kategori spises og skal fortsatt ha vekt.
    const basil = {
      ingredientId: "ing-mvt-basilikum",
      slug: "basilikum",
      category: "krydder_urter",
    };
    expect(ruleAllowsCountedLineWithoutWeight([rule], { ...basil })).toBe(false);
    expect(
      ruleAllowsCountedLineWithoutWeight([herbRule({ categories: ["krydder_urter"] })], spice),
    ).toBe(false);
  });

  it("urter i blader slipper vekt bare med sin egen tillatelse (#957)", () => {
    const leaves = {
      ingredientId: "ing-mvt-basilikum",
      slug: "basilikum",
      category: "krydder_urter",
      uncounted: "herb_leaves" as const,
    };
    const scope = { categories: ["krydder_urter" as const] };
    const allows = (grant: ClarificationGrant) =>
      ruleAllowsCountedLineWithoutWeight([herbRule(scope, [grant])], leaves);
    expect(allows("herb_leaves_without_weight")).toBe(true);
    expect(allows("counted_spice_without_weight")).toBe(false);
    expect(ruleAllowsCountedLineWithoutWeight([], leaves)).toBe(false);
  });

  it("«1 stk dill» trenger fortsatt vekt når dill er krydder og urter (#608, regel 4ea97974)", () => {
    const rule = herbRule({ categories: ["krydder_urter"] }, ["counted_spice_without_weight"]);
    const dill = { ...DILL, category: "krydder_urter" };
    expect(ruleAllowsCountedLineWithoutWeight([rule], dill)).toBe(false);
  });

  it("ferske urter får klimatall, ikke «ikke aktuelt», også som krydder og urter (regel 2ee2b97e og a76136bb)", () => {
    const dill = { ...DILL, category: "krydder_urter" };
    const freshHerbs = herbRule(
      { ingredients: ["basilikum", "koriander", "dill", "persille"], dimensions: ["environment"] },
      ["fill_environment_hole"],
    );
    // Regelen for salt, vann og tørket krydder gjelder kategorien, men gir ingen automatisk tillatelse.
    const driedSpice = herbRule({
      categories: ["krydder_urter", "annet", "sauser_smakstilsetninger"],
      dimensions: ["environment"],
    });
    const rules = [freshHerbs, driedSpice];
    expect(ruleAllowsEnvironmentHole(rules, dill)).toBe(true);
    expect(ruleAllowsNotApplicable(rules, { ...dill, dimension: "environment" })).toBe(false);
  });

  it("timian er fersk urt og får klimatall, mens tørket timian er krydder (#1176)", () => {
    // Virkeområdet etter migrasjonen 20270102160000. «Oregano» er den tørkede varen, og står ikke der.
    const rules = [
      herbRule({ ingredients: ["dill", "timian"], dimensions: ["environment"] }, [
        "fill_environment_hole",
      ]),
    ];
    const thyme = { ingredientId: "ing-mvt-timian", slug: "timian", category: "krydder_urter" };
    const dried = { ...thyme, ingredientId: "ing-mvt-torket-timian", slug: "torket-timian" };
    expect(ruleAllowsEnvironmentHole(rules, thyme)).toBe(true);
    const oregano = { ...thyme, ingredientId: "ing-mvt-oregano", slug: "oregano" };
    expect(ruleAllowsEnvironmentHole(rules, dried)).toBe(false);
    expect(ruleAllowsEnvironmentHole(rules, oregano)).toBe(false);
  });

  it("«ikke aktuelt» gjelder bare dimensjonen og kategorien i regelen", () => {
    const rule = herbRule({ categories: ["sauser_smakstilsetninger"], dimensions: ["nutrition"] }, [
      "allow_not_applicable",
    ]);
    expect(ruleAllowsNotApplicable([rule], { ...VANILLA, dimension: "nutrition" })).toBe(true);
    expect(ruleAllowsNotApplicable([rule], { ...VANILLA, dimension: "price" })).toBe(false);
    expect(ruleAllowsNotApplicable([rule], { ...DILL, dimension: "nutrition" })).toBe(false);
  });
});

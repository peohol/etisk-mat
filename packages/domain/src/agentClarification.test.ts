import { describe, expect, it } from "vitest";
import {
  clarificationGrants,
  rulesGranting,
  applicableClarificationRules,
  clarificationAnswerText,
  CLARIFICATION_ANSWER_MAX,
  CLARIFICATION_COMMENT_MAX,
  clarificationScopeMatches,
  isScopeNarrowerOrEqual,
  ClarificationScope,
  type Clarification,
} from "./agentClarification";

const OPTIONS = [
  { label: "Som vann", consequence: "Vaniljeekstrakt regnes som 1 g per ml." },
  { label: "Vent", consequence: "Hullet står åpent til en kilde finnes." },
];

function rule(
  scope: ClarificationScope,
  status: Clarification["status"] = "decided",
): Clarification {
  return {
    id: "6f1c1e4a-1d2b-4c3d-8e9f-0a1b2c3d4e5f",
    status,
    title: "Hvilken tetthet?",
    question: "Hvilken tetthet skal vi bruke?",
    background: "",
    recommendation: "",
    options: OPTIONS,
    recommendedOption: 0,
    scope,
    taskIds: [],
    raisedBy: "koordinator",
    raisedAt: "2026-12-09T14:00:00.000Z",
    answer: status === "open" ? null : "Som vann.",
    chosenOption: status === "open" ? null : 0,
    decidedBy: status === "open" ? null : "Peder",
    decidedAt: status === "open" ? null : "2026-12-09T14:10:00.000Z",
    closedNote: null,
    closedAt: null,
    updatedAt: "2026-12-09T14:10:00.000Z",
  };
}

describe("virkeområde for regler fra avklaringskøen", () => {
  it("krever minst ett avgrensende felt, så en regel aldri gjelder alt", () => {
    expect(ClarificationScope.safeParse({}).success).toBe(false);
    expect(ClarificationScope.safeParse({ ingredients: [] }).success).toBe(false);
    expect(ClarificationScope.safeParse({ dimensions: ["price"] }).success).toBe(true);
    expect(ClarificationScope.safeParse({ dimensions: ["price"], extra: 1 }).success).toBe(false);
  });

  it("alle satte felt må treffe; id og slug gjelder begge", () => {
    const scope = { ingredients: ["vaniljeekstrakt"], dimensions: ["price" as const] };
    const keys = ["ing-vanilje", "vaniljeekstrakt"];
    expect(clarificationScopeMatches(scope, { ingredientKeys: keys, dimension: "price" })).toBe(
      true,
    );
    expect(clarificationScopeMatches(scope, { ingredientKeys: keys, dimension: "nutrition" })).toBe(
      false,
    );
    expect(
      clarificationScopeMatches(scope, { ingredientKeys: ["oliven"], dimension: "price" }),
    ).toBe(false);
    // Ingrediensoppslag uten dimensjon viser regelen, fordi den gjelder en av ingrediensens dimensjoner.
    expect(clarificationScopeMatches(scope, { ingredientKeys: keys })).toBe(true);
  });

  it("kategori må være kjent for å treffe en kategoriregel", () => {
    const scope = { categories: ["krydder_urter" as const] };
    expect(
      clarificationScopeMatches(scope, { ingredientKeys: ["pepper"], category: "krydder_urter" }),
    ).toBe(true);
    expect(clarificationScopeMatches(scope, { ingredientKeys: ["pepper"] })).toBe(false);
  });

  it("en kontroll følger reglene for arbeidet den kontrollerer (#684)", () => {
    // Virkeområdet til den avgjorte regelen om mengdeintervaller (#616).
    const interval: ClarificationScope = {
      taskKinds: ["resolve_recipe_issue", "import_recipe", "review_recipe", "quality_check"],
    };
    const check = (scope: ClarificationScope, reviewedTaskKind: string | null) =>
      clarificationScopeMatches(scope, { taskKind: "quality_check", reviewedTaskKind });
    expect(check(interval, "review_ingredient")).toBe(false);
    expect(check(interval, "fill_gap")).toBe(false);
    expect(check(interval, "resolve_recipe_issue")).toBe(true);
    // Kontrolløren ser regelen agenten fulgte, også når den ikke nevner kontroller.
    expect(check({ taskKinds: ["resolve_recipe_issue"] }, "resolve_recipe_issue")).toBe(true);
    // En regel for alle kontroller, og en kontroll av ukjent type, virker som før.
    expect(check({ taskKinds: ["quality_check"] }, "review_ingredient")).toBe(true);
    expect(check(interval, null)).toBe(true);
  });

  it("virkeområdet kan bare snevres inn, aldri utvides", () => {
    const original = { ingredients: ["oliven", "kapers"], dimensions: ["price" as const] };
    expect(isScopeNarrowerOrEqual(original, original)).toBe(true);
    expect(
      isScopeNarrowerOrEqual(original, { ingredients: ["oliven"], dimensions: ["price"] }),
    ).toBe(true);
    expect(
      isScopeNarrowerOrEqual(original, {
        ingredients: ["oliven"],
        dimensions: ["price"],
        taskKinds: ["fill_gap"],
      }),
    ).toBe(true);
    expect(isScopeNarrowerOrEqual(original, { dimensions: ["price"] })).toBe(false);
    expect(
      isScopeNarrowerOrEqual(original, { ingredients: ["oliven", "sild"], dimensions: ["price"] }),
    ).toBe(false);
    expect(
      isScopeNarrowerOrEqual(original, {
        ingredients: ["oliven"],
        dimensions: ["price", "welfare"],
      }),
    ).toBe(false);
  });

  it("lengste svarvalg pluss lengste merknad får plass i databasen", () => {
    const longest = [
      { label: "x".repeat(80), consequence: "y".repeat(500) },
      { label: "b", consequence: "kort svar" },
    ];
    const text = clarificationAnswerText(longest, 0, "z".repeat(CLARIFICATION_COMMENT_MAX));
    expect(text.length).toBeLessThanOrEqual(CLARIFICATION_ANSWER_MAX);
  });

  it("bare avgjorte spørsmål er gjeldende regler", () => {
    const target = { ingredientKeys: ["vaniljeekstrakt"], dimension: "price" };
    const scope = { ingredients: ["vaniljeekstrakt"] };
    expect(applicableClarificationRules([rule(scope, "open")], target)).toEqual([]);
    expect(applicableClarificationRules([rule(scope, "retired")], target)).toEqual([]);
    expect(applicableClarificationRules([rule(scope)], target)).toHaveLength(1);
  });

  it("svarteksten er valgt svar og eventuell merknad", () => {
    expect(clarificationAnswerText(OPTIONS, 0, "")).toBe(
      "Som vann: Vaniljeekstrakt regnes som 1 g per ml.",
    );
    expect(clarificationAnswerText(OPTIONS, 1, " Sjekk igjen i mars. ")).toBe(
      "Vent: Hullet står åpent til en kilde finnes. Merknad: Sjekk igjen i mars.",
    );
    expect(clarificationAnswerText(OPTIONS, null, "Bruk 1,1 g per ml.")).toBe("Bruk 1,1 g per ml.");
  });
});

describe("clarificationGrants (ADR 0184)", () => {
  const options = [
    {
      label: "Uten mengde",
      consequence: "Står uten mengde.",
      grants: ["accept_unspecified" as const],
    },
    { label: "Anslå", consequence: "Agentene anslår." },
  ];
  it("gir bare handlingene på det valgte svaret i en avgjort regel", () => {
    expect(clarificationGrants({ status: "decided", options, chosenOption: 0 })).toEqual([
      "accept_unspecified",
    ]);
    expect(clarificationGrants({ status: "decided", options, chosenOption: 1 })).toEqual([]);
    expect(clarificationGrants({ status: "decided", options, chosenOption: null })).toEqual([]);
    expect(clarificationGrants({ status: "retired", options, chosenOption: 0 })).toEqual([]);
  });
});

describe("rulesGranting (ADR 0184)", () => {
  const herbs = {
    status: "decided" as const,
    options: [
      {
        label: "Andre grønnsaker",
        consequence: "Ferske urter får klimatall fra «andre grønnsaker».",
        grants: ["fill_environment_hole" as const],
      },
      { label: "Ærlig hull", consequence: "Hullet står." },
    ],
    chosenOption: 0,
    scope: { ingredients: ["basilikum"], dimensions: ["environment" as const] },
  } as unknown as Clarification;
  it("gir lov bare for handlingen, ingrediensen og dimensjonen regelen gjelder", () => {
    const target = { ingredientKeys: ["ing-mvt-basilikum", "basilikum"], dimension: "environment" };
    expect(rulesGranting([herbs], "fill_environment_hole", target)).toHaveLength(1);
    expect(rulesGranting([herbs], "accept_unspecified", target)).toHaveLength(0);
    expect(
      rulesGranting([herbs], "fill_environment_hole", { ...target, dimension: "price" }),
    ).toHaveLength(0);
    expect(
      rulesGranting([herbs], "fill_environment_hole", { ...target, ingredientKeys: ["dill"] }),
    ).toHaveLength(0);
  });
});

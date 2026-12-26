import { beforeEach, describe, expect, it, vi } from "vitest";
import { IMPACT_UNAVAILABLE } from "@etisk-mat/agent-api";
import type { EvidenceItem, IngredientWelfareSource } from "@etisk-mat/domain";
import { agentEnvironmentEvidence } from "./agent-fill";

vi.mock("server-only", () => ({}));

const state: { evidence: EvidenceItem[] | null; welfare: IngredientWelfareSource[] | null } = {
  evidence: [],
  welfare: [],
};
vi.mock("@/lib/supabase/ingredient-admin-evidence", () => ({
  loadIngredientAdminEvidenceStrict: async () => state.evidence,
}));
vi.mock("@/lib/supabase/ingredient-welfare-source", async () => {
  const { expandWelfareSources } = await import("@/data/ingredient-welfare-source");
  return {
    loadIngredientWelfareSourcesStrict: async () => state.welfare,
    welfareExpansionFrom: expandWelfareSources,
  };
});

const { currentImpactFor } = await import("./current-impact");

describe("currentImpactFor (get_ingredient for kontrolløren, #684)", () => {
  beforeEach(() => {
    state.evidence = [];
    state.welfare = [];
  });

  it("viser klimatall fylt gjennom køen, med agentens valg og begrunnelse", async () => {
    const spinach = { id: "ing-spinat", slug: "spinat" };
    expect(await currentImpactFor(spinach)).toEqual({ environment: [], welfare: [] });
    state.evidence = agentEnvironmentEvidence(
      "ing-spinat",
      "Spinat",
      "Other Vegetables",
      "Bladgrønnsak uten egen kategori.",
    );
    const result = await currentImpactFor(spinach);
    if ("unavailable" in result) throw new Error("forventet tall");
    // 0,53 kg CO2e per kg: «Other Vegetables» i Poore & Nemecek (2018), datasett S2, Mean.
    expect(result.environment.find((item) => item.valueUnit === "kg_co2e")?.value).toBeCloseTo(
      0.53,
      2,
    );
    expect(result.environment[0]?.notes).toContain("Bladgrønnsak uten egen kategori.");
  });

  it("tar med kildedyret og begrunnelsen bak dyrevelferdstallene", async () => {
    state.welfare = [
      {
        ingredientId: "ing-pecorino",
        sourceAnimal: "sau",
        rationale: "Sauemelk. Norsk rubrikk brukt som stedfortreder.",
      },
    ];
    const result = await currentImpactFor({ id: "ing-pecorino", slug: "pecorino" });
    if ("unavailable" in result) throw new Error("forventet tall");
    expect(result.welfare.length).toBeGreaterThan(0);
    expect(result.welfareSource).toEqual({
      sourceAnimal: "sau",
      rationale: "Sauemelk. Norsk rubrikk brukt som stedfortreder.",
    });
  });

  it("skiller lesefeil fra «har ikke tall»", async () => {
    const unknown = { id: "ing-finnes-ikke", slug: "finnes-ikke" };
    state.evidence = null;
    expect(await currentImpactFor(unknown)).toEqual(IMPACT_UNAVAILABLE);
    state.evidence = [];
    state.welfare = null;
    expect(await currentImpactFor(unknown)).toEqual(IMPACT_UNAVAILABLE);
  });
});

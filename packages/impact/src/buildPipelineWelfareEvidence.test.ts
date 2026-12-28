import { describe, expect, it } from "vitest";
import type { IngredientWelfareSource } from "@etisk-mat/domain";
import { unionIngredientWelfareSources } from "@etisk-mat/domain";
import { buildPipelineWelfareEvidence } from "./index";

/**
 * Seam-test for DB∪seed-laget (ADR 0131-speil): `buildPipelineWelfareEvidence` avleder velferdsbevis
 * deterministisk fra en liste kildedyr-klassifiseringer, så web/worker kan union-e DB-klassifiseringer
 * over seedet og bygge et per-forespørsel-kart med samme avledning.
 */
describe("buildPipelineWelfareEvidence", () => {
  it("avleder velferdsbevis for ing-mvt-ingredienser fra kildedyret", () => {
    const sources: IngredientWelfareSource[] = [
      { ingredientId: "ing-mvt-cheddar", sourceAnimal: "melkeku", rationale: "kumelkost" },
    ];
    const map = buildPipelineWelfareEvidence(sources);
    expect(map.has("ing-mvt-cheddar")).toBe(true);
    expect(map.get("ing-mvt-cheddar")?.length ?? 0).toBeGreaterThan(0);
  });

  it("gjelder også ingredienser utenfor Matvaretabellen (#928)", () => {
    const map = buildPipelineWelfareEvidence([
      { ingredientId: "ing-kjernemelk", sourceAnimal: "melkeku", rationale: "kumelkprodukt" },
      { ingredientId: "ing-challah", sourceAnimal: "verpehøne", rationale: "egg i brødet" },
    ]);
    const units = (id: string) => map.get(id)?.map(({ valueUnit }) => valueUnit) ?? [];
    expect(units("ing-kjernemelk")).toContain("wq_health");
    expect(units("ing-kjernemelk")).not.toContain("animal_calorie_share");
    expect(units("ing-challah")).toEqual(
      expect.arrayContaining(["wq_health", "animal_calorie_share"]),
    );
  });

  it("union (DB vinner) endrer avledningen: DB-kildedyr overstyrer seedet", () => {
    const seed: IngredientWelfareSource[] = [
      { ingredientId: "ing-mvt-x", sourceAnimal: "melkeku", rationale: "seed" },
    ];
    const fromDb: IngredientWelfareSource[] = [
      { ingredientId: "ing-mvt-x", sourceAnimal: "geit", rationale: "db vinner" },
    ];
    const seedMap = buildPipelineWelfareEvidence(seed);
    const unionMap = buildPipelineWelfareEvidence(unionIngredientWelfareSources(seed, fromDb));
    // Begge gir bevis for ingrediensen, men avledningen skal speile ULIKE kildedyr (ku vs. geit).
    expect(seedMap.has("ing-mvt-x")).toBe(true);
    expect(unionMap.has("ing-mvt-x")).toBe(true);
    expect(JSON.stringify(unionMap.get("ing-mvt-x"))).not.toEqual(
      JSON.stringify(seedMap.get("ing-mvt-x")),
    );
  });
});

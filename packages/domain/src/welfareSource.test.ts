import { describe, expect, it } from "vitest";
import {
  IngredientWelfareSource,
  WelfareSourceAnimal,
  unionIngredientWelfareSources,
} from "./welfareSource";

describe("WelfareSourceAnimal / IngredientWelfareSource (ADR 0136)", () => {
  it("godtar de rubrikk-dekte kildedyrene (inkl. sau/lam/geit, ADR 0137; gris/slaktekylling, ADR 0141; kalkun/and, ADR 0151; storfe, #760; villfisk, #1013)", () => {
    for (const animal of [
      "melkeku",
      "verpehøne",
      "oppdrettslaks",
      "sau",
      "lam",
      "geit",
      "gris",
      "slaktekylling",
      "kalkun",
      "and",
      "storfe",
      "villfisk",
    ]) {
      expect(WelfareSourceAnimal.safeParse(animal).success).toBe(true);
    }
    // Dyr vi ennå ikke har en rubrikk for avvises (forblir «Ikke vurdert», ADR 0135).
    expect(WelfareSourceAnimal.safeParse("kanin").success).toBe(false);
    expect(WelfareSourceAnimal.safeParse("struts").success).toBe(false);
  });

  it("krever ingredientId, kildedyr og en begrunnelse", () => {
    expect(
      IngredientWelfareSource.safeParse({
        ingredientId: "ing-mvt-matflote",
        sourceAnimal: "melkeku",
        rationale: "Kumelkprodukt.",
      }).success,
    ).toBe(true);
    expect(
      IngredientWelfareSource.safeParse({
        ingredientId: "ing-mvt-matflote",
        sourceAnimal: "melkeku",
        rationale: "",
      }).success,
    ).toBe(false);
  });
});

describe("unionIngredientWelfareSources (DB vinner, seed fallback)", () => {
  const seed: IngredientWelfareSource[] = [
    { ingredientId: "ing-mvt-melk", sourceAnimal: "melkeku", rationale: "seed" },
    { ingredientId: "ing-mvt-egg", sourceAnimal: "verpehøne", rationale: "seed" },
  ];

  it("DB overstyrer seed per ingrediens, og nye DB-oppføringer legges til", () => {
    const fromDb: IngredientWelfareSource[] = [
      { ingredientId: "ing-mvt-egg", sourceAnimal: "verpehøne", rationale: "db-overstyrt" },
      { ingredientId: "ing-mvt-matflote", sourceAnimal: "melkeku", rationale: "ny" },
    ];
    const result = unionIngredientWelfareSources(seed, fromDb);
    expect(result).toHaveLength(3);
    expect(result.find((s) => s.ingredientId === "ing-mvt-egg")?.rationale).toBe("db-overstyrt");
    expect(result.find((s) => s.ingredientId === "ing-mvt-matflote")?.sourceAnimal).toBe("melkeku");
    expect(result.find((s) => s.ingredientId === "ing-mvt-melk")?.rationale).toBe("seed");
  });
});

import { describe, expect, it } from "vitest";
import type { Ingredient, IngredientWelfareSource } from "@etisk-mat/domain";
import { pipelineWelfareEvidenceByIngredientId } from "@etisk-mat/impact";
import {
  expandWelfareSources,
  unionWelfareSources,
  SEED_WELFARE_EXPANSION,
} from "./ingredient-welfare-source";
import { ingredientImpactScores } from "./ingredient-impact";

// En animalsk korpus-ingrediens (fisk) UTEN kildedyr-klassifisering i seedet, så velferd er RELEVANT
// (animalsk kategori) men uten bevis ⇒ «Ikke vurdert» – helt til et kildedyr klassifiseres.
const laksIngredient: Ingredient = {
  id: "ing-mvt-testlaks",
  slug: "testlaks",
  canonicalName: "Testlaks",
  category: "fisk_skalldyr",
  isExampleData: false,
} as unknown as Ingredient;

describe("unionWelfareSources (DB vinner, seed som fallback – ADR 0131-speil)", () => {
  const seed: IngredientWelfareSource[] = [
    { ingredientId: "ing-mvt-egg", sourceAnimal: "verpehøne", rationale: "seed-egg" },
    { ingredientId: "ing-mvt-melk", sourceAnimal: "melkeku", rationale: "kun seed" },
  ];

  it("lar en DB-klassifisering overstyre seed for samme ingrediens", () => {
    const fromDb: IngredientWelfareSource[] = [
      { ingredientId: "ing-mvt-egg", sourceAnimal: "melkeku", rationale: "db vinner" },
    ];
    const result = unionWelfareSources(seed, fromDb);
    const egg = result.find((s) => s.ingredientId === "ing-mvt-egg");
    expect(egg?.sourceAnimal).toBe("melkeku");
    expect(egg?.rationale).toBe("db vinner");
  });

  it("beholder seed-klassifiseringer DB ikke har (fallback)", () => {
    const result = unionWelfareSources(seed, []);
    expect(result.find((s) => s.ingredientId === "ing-mvt-melk")).toBeDefined();
  });

  it("tar med nye DB-klassifiseringer i tillegg til seed", () => {
    const fromDb: IngredientWelfareSource[] = [
      { ingredientId: "ing-mvt-testlaks", sourceAnimal: "oppdrettslaks", rationale: "ny" },
    ];
    const result = unionWelfareSources(seed, fromDb);
    expect(result.find((s) => s.ingredientId === "ing-mvt-testlaks")).toBeDefined();
    expect(result).toHaveLength(3);
  });
});

describe("SEED_WELFARE_EXPANSION (rask sti = IDENTISK oppførsel når DB er tom)", () => {
  it("gjenbruker det statiske modul-nivå-kartet (referanse-likhet)", () => {
    expect(SEED_WELFARE_EXPANSION.welfareEvidenceByIngredientId).toBe(
      pipelineWelfareEvidenceByIngredientId,
    );
  });
});

describe("expandWelfareSources (avleder velferdsbevis fra kildedyr)", () => {
  it("bygger velferdsbevis for en `ing-mvt-*`-ingrediens gitt kildedyret", () => {
    const expansion = expandWelfareSources([
      { ingredientId: laksIngredient.id, sourceAnimal: "oppdrettslaks", rationale: "test" },
    ]);
    expect(
      expansion.welfareEvidenceByIngredientId.get(laksIngredient.id)?.length ?? 0,
    ).toBeGreaterThan(0);
  });

  it("emitterer bevis også for publiserte UTKAST-ingredienser (ikke-`ing-mvt-*`, Codex P2)", () => {
    // `ing-kjernemelk` (meieri) er et ekte utkast brukt i bananbrød. En admin-klassifisering av et
    // utkast må gi velferdsbevis – ellers forblir det «Ikke vurdert» selv med en lagret DB-rad.
    const expansion = expandWelfareSources([
      { ingredientId: "ing-kjernemelk", sourceAnimal: "melkeku", rationale: "kumelkprodukt" },
    ]);
    expect(
      expansion.welfareEvidenceByIngredientId.get("ing-kjernemelk")?.length ?? 0,
    ).toBeGreaterThan(0);
  });
});

describe("ingredientImpactScores med DB∪seed-kildedyr (korrekthetssensitivt)", () => {
  it("uten kildedyr er en animalsk ingrediens RELEVANT men uten velferdsskår («Ikke vurdert»)", () => {
    const impact = ingredientImpactScores(laksIngredient, SEED_WELFARE_EXPANSION.welfareEvidenceByIngredientId);
    expect(impact.welfareApplicable).toBe(true);
    expect(impact.welfareScore).toBeNull();
  });

  it("et DB-klassifisert kildedyr gir velferdsskår der det før var «Ikke vurdert»", () => {
    const expansion = expandWelfareSources([
      { ingredientId: laksIngredient.id, sourceAnimal: "oppdrettslaks", rationale: "db-klassifisert" },
    ]);
    const impact = ingredientImpactScores(
      laksIngredient,
      expansion.welfareEvidenceByIngredientId,
    );
    expect(impact.welfareApplicable).toBe(true);
    expect(impact.welfareScore).not.toBeNull();
    expect(impact.welfareSources.length).toBeGreaterThan(0);
  });

  it("gjelder også en UTKAST-ingrediens (ikke-`ing-mvt-*`), f.eks. kjernemelk → melkeku", () => {
    // En klassifisering av et publisert utkast (meieri) gir velferdsskår, ikke «Ikke vurdert».
    const kjernemelk: Ingredient = {
      id: "ing-kjernemelk",
      slug: "kjernemelk",
      canonicalName: "Kjernemelk",
      category: "meieri",
      isExampleData: false,
    } as unknown as Ingredient;
    const expansion = expandWelfareSources([
      { ingredientId: kjernemelk.id, sourceAnimal: "melkeku", rationale: "kumelkprodukt" },
    ]);
    const impact = ingredientImpactScores(kjernemelk, expansion.welfareEvidenceByIngredientId);
    expect(impact.welfareApplicable).toBe(true);
    expect(impact.welfareScore).not.toBeNull();
  });
});

describe("WelfareEvidenceExpansion.signature (rute-trygg memoiseringsnøkkel)", () => {
  const a: IngredientWelfareSource = {
    ingredientId: "ing-mvt-egg",
    sourceAnimal: "verpehøne",
    rationale: "a",
  };
  const b: IngredientWelfareSource = {
    ingredientId: "ing-mvt-melk",
    sourceAnimal: "melkeku",
    rationale: "b",
  };

  it("er uavhengig av rekkefølge og av rationale/provenanceRunId", () => {
    expect(expandWelfareSources([a, b]).signature).toBe(expandWelfareSources([b, a]).signature);
    expect(
      expandWelfareSources([{ ...a, rationale: "ulik", provenanceRunId: undefined }]).signature,
    ).toBe(expandWelfareSources([a]).signature);
  });

  it("skiller seg når kildedyret endres (så cachen ikke gjenbrukes feil)", () => {
    expect(expandWelfareSources([a]).signature).not.toBe(
      expandWelfareSources([{ ...a, sourceAnimal: "melkeku" }]).signature,
    );
  });
});

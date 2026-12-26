import { describe, expect, it } from "vitest";
import { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { pipelineEnvironmentEvidenceByIngredientId } from "@etisk-mat/impact";
import { impactScoresFromEvidence, ingredientImpactScores } from "./ingredient-impact";

const TS = "2026-06-01T00:00:00.000Z";

function corpusIngredient(id: string): Ingredient {
  const found = matvaretabellenImport.ingredients.find((item) => item.id === id);
  if (!found) throw new Error(`Mangler testingrediens ${id}`);
  return found;
}

/** Minimal ingrediens med en id som IKKE finnes i impact-datasettene. */
function syntheticIngredient(overrides: Record<string, unknown>): Ingredient {
  return Ingredient.parse({
    id: "ing-uten-impact-bevis",
    canonicalName: "Testvare",
    slug: "testvare",
    category: "annet",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

describe("ingredientImpactScores (Fase 5)", () => {
  it("gir miljøskår med kilder for en plante-ingrediens, men ingen velferd (ikke relevant)", () => {
    const result = ingredientImpactScores(corpusIngredient("ing-mvt-gulrot"));
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.environmentSources.length).toBeGreaterThan(0);
    expect(result.welfareScore).toBeNull();
    expect(result.welfareSources).toEqual([]);
    expect(result.welfareApplicable).toBe(false);
  });

  it("gir både miljø- og velferdsskår (med Animalia-kilde) for melk", () => {
    const result = ingredientImpactScores(corpusIngredient("ing-mvt-melk"));
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.welfareScore?.dimension).toBe("welfare");
    expect(result.welfareApplicable).toBe(true);
    expect(
      result.welfareSources.some((source) => source.id === "src-animalia-kjottets-tilstand"),
    ).toBe(true);
  });

  it("gir velferd for egg via pipeline-id (ing-mvt-egg) – uavhengig av korpus-medlemskap", () => {
    // ing-mvt-egg trenger ikke ligge i det publiserte korpuset; velferdsbeviset er bundet på id-en.
    const egg = syntheticIngredient({ id: "ing-mvt-egg", category: "egg", slug: "egg" });
    const result = ingredientImpactScores(egg);
    expect(result.welfareApplicable).toBe(true);
    expect(result.welfareScore?.dimension).toBe("welfare");
    expect(result.welfareSources.length).toBeGreaterThan(0);
  });

  it("animalsk ingrediens UTEN bevis: relevant, men ingen skår (skiller «ikke vurdert» fra «ikke relevant»)", () => {
    const result = ingredientImpactScores(syntheticIngredient({ category: "kjøtt" }));
    expect(result.welfareApplicable).toBe(true);
    expect(result.welfareScore).toBeNull();
    expect(result.environmentScore).toBeNull();
  });

  it("plante-ingrediens uten impact-bevis: alt null/tomt, velferd ikke relevant", () => {
    const result = ingredientImpactScores(syntheticIngredient({ category: "grønnsak" }));
    expect(result.environmentScore).toBeNull();
    expect(result.environmentSources).toEqual([]);
    expect(result.welfareScore).toBeNull();
    expect(result.welfareApplicable).toBe(false);
  });
});

describe("impactScoresFromEvidence – union-mekanismen (admin-bevis, Fase 5 slice 2)", () => {
  it("regner miljøskår fra EKSPLISITT oppgitte bevis (slik admin-fylte hull union-es inn)", () => {
    // Bruk reelle miljøbevis, men RE-NØKLE dem til en ingrediens som IKKE finnes i impact-datasettene
    // (slik et admin-fylt bevis er nøklet på sin egen ingrediens). Beviser at en admin-fylt miljørad
    // alene gir en skår på ingredienssiden – akkurat som i oppskriftsskåringen.
    const base = pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-gulrot") ?? [];
    expect(base.length).toBeGreaterThan(0);
    const adminEvidence = base.map((item) => ({ ...item, subjectId: "ing-admin-fylt" }));
    const result = impactScoresFromEvidence(
      syntheticIngredient({ id: "ing-admin-fylt", category: "grønnsak" }),
      adminEvidence,
      [],
    );
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.environmentSources.length).toBeGreaterThan(0);
  });

  it("et avskogingsflagg alene gir skår, men ikke klimatall (smør, #750)", () => {
    const bio = (pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-gulrot") ?? []).filter(
      (item) => item.valueUnit === "biodiversity_risk",
    );
    expect(bio).toHaveLength(1);
    const result = impactScoresFromEvidence(
      syntheticIngredient({ id: "ing-mvt-gulrot", category: "grønnsak" }),
      bio,
      [],
    );
    expect(result.environmentScore).not.toBeNull();
    expect(result.environmentCovered).toBe(false);
  });

  it("klimatall uten økotoksisitet er ikke full miljødekning (#801)", () => {
    const evidence = pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-gulrot") ?? [];
    const covered = (items: typeof evidence) =>
      impactScoresFromEvidence(
        syntheticIngredient({ id: "ing-mvt-gulrot", category: "grønnsak" }),
        items,
        [],
      ).environmentCovered;
    expect(covered(evidence)).toBe(true);
    expect(covered(evidence.filter((item) => item.valueUnit !== "ctue_ecotox"))).toBe(false);
  });

  it("uten bevis: ingen skår", () => {
    const result = impactScoresFromEvidence(syntheticIngredient({ category: "grønnsak" }), [], []);
    expect(result.environmentScore).toBeNull();
    expect(result.welfareScore).toBeNull();
    expect(result.welfareApplicable).toBe(false);
  });

  it("bevarer kildemerket for admin-bevis uten sourceRecordId (provenans, Codex P2)", () => {
    // Admin-innlagt enter_data-bevis har `source.id`/`title` men INGEN `sourceRecordId`. Kildemerket
    // skal likevel vises (med admin-kildens tittel), ellers mister vi provenansen for manuell data.
    const base = pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-gulrot") ?? [];
    const adminEvidence = base.map((item) => ({
      ...item,
      subjectId: "ing-admin-fylt",
      source: {
        ...item.source,
        sourceRecordId: undefined,
        id: "srcm-admin-test",
        title: "Adminkilde X",
      },
    }));
    const result = impactScoresFromEvidence(
      syntheticIngredient({ id: "ing-admin-fylt", category: "grønnsak" }),
      adminEvidence,
      [],
    );
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.environmentSources.some((source) => source.title === "Adminkilde X")).toBe(true);
  });
});

describe("sammensatt vare (#756)", () => {
  it("majones viser kildene til både eggevelferden og den animalske andelen med navn", () => {
    const majones = syntheticIngredient({
      id: "ing-mvt-majones",
      canonicalName: "Majones",
      slug: "majones",
      category: "sauser_smakstilsetninger",
      isExampleData: false,
    });
    const { welfareScore, welfareSources } = ingredientImpactScores(majones);
    expect(welfareScore?.value).toBeGreaterThan(95);
    expect(welfareSources.map((tag) => tag.title)).toEqual([
      "Animalia – Kjøttets tilstand",
      "Matvaretabellen",
    ]);
  });
});

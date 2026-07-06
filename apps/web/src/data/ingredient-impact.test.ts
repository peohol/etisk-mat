import { describe, expect, it } from "vitest";
import { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { pipelineEnvironmentEvidenceByIngredientId } from "@etisk-mat/impact";
import { impactScoresFromEvidence, ingredientImpactScores } from "./ingredient-impact";
import { buildManualEnvironmentEvidence } from "./manual-environment-evidence";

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

  it("uten bevis: ingen skår", () => {
    const result = impactScoresFromEvidence(syntheticIngredient({ category: "grønnsak" }), [], []);
    expect(result.environmentScore).toBeNull();
    expect(result.welfareScore).toBeNull();
    expect(result.welfareApplicable).toBe(false);
  });

  it("egendefinert kilde (uten sourceRecordId) OVERSTYRER kuratert miljødata (ADR 0170)", () => {
    // Kuratert P&N-data (har sourceRecordId) + en egendefinert admin-kilde (uten) for SAMME ingrediens.
    // Skåringen skal bruke KUN den egendefinerte kilden, så kildemerket viser bare den – ikke P&N.
    const curated = (pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-gulrot") ?? []).map(
      (item) => ({ ...item, subjectId: "ing-override" }),
    );
    expect(curated.some((item) => item.source.sourceRecordId !== undefined)).toBe(true);
    const manual = buildManualEnvironmentEvidence({
      ingredientId: "ing-override",
      source: { sourceTitle: "Min egenkilde", values: { climate: 0.5, land: 0.3 } },
      now: "2026-07-06T00:00:00.000Z",
    });
    const result = impactScoresFromEvidence(
      syntheticIngredient({ id: "ing-override", category: "grønnsak" }),
      [...curated, ...manual],
      [],
    );
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.environmentSources.map((source) => source.title)).toEqual(["Min egenkilde"]);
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

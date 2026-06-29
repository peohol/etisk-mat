import { describe, expect, it } from "vitest";
import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  dedupeNutrientEvidence,
  distinctNutritionSourceTags,
  publishedIngredientNutrition,
} from "./published-ingredient-detail";
import { publishedIngredients } from "./published-ingredients";

/** Et næringsbevis med en minimal kilde (for kildemerke-testene). */
function nutritionEvidence(source: {
  id: string;
  title: string;
  sourceRecordId?: string;
}): EvidenceItem {
  return {
    id: "ev-1",
    subjectType: "ingredient",
    subjectId: "ing-test",
    dimension: "health",
    value: 5,
    valueUnit: "g_protein",
    valueBasis: "per_100g",
    confidence: 0.7,
    source: {
      sourceType: "other",
      retrievedAt: "2026-06-28T00:00:00.000Z",
      retrievalMethod: "manual",
      reliabilityTier: "unknown",
      ...source,
    },
  } as unknown as EvidenceItem;
}

function ingredient(id: string): Ingredient {
  const found = matvaretabellenImport.ingredients.find((item) => item.id === id);
  if (!found) throw new Error(`Mangler testingrediens ${id}`);
  return found;
}

describe("publishedIngredientNutrition – miljø/velferd (Fase D, problem 6)", () => {
  it("gir miljøskår med kilder for en plante-ingrediens, men ingen velferdsskår", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-gulrot"));
    expect(result.environmentScore).not.toBeNull();
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.environmentSources.length).toBeGreaterThan(0);
    // Plante → velferd er ikke relevant (skal ikke vises i det hele tatt).
    expect(result.welfareScore).toBeNull();
    expect(result.welfareSources).toEqual([]);
    expect(result.welfareApplicable).toBe(false);
  });

  it("gir både miljø- og velferdsskår (med Animalia-kilde) for melk", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-melk"));
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.welfareScore?.dimension).toBe("welfare");
    expect(result.welfareApplicable).toBe(true);
    expect(
      result.welfareSources.some((source) => source.id === "src-animalia-kjottets-tilstand"),
    ).toBe(true);
  });

  it("beholder helseskåren uendret", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-gulrot"));
    expect(result.healthScore?.dimension).toBe("health");
  });

  it("oppgir Matvaretabellen som næringskilde for en korpus-ingrediens", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-gulrot"));
    expect(result.nutritionSources.some((source) => source.id === "src-matvaretabellen")).toBe(
      true,
    );
  });

  it("attribuerer helseskåren til kildene den faktisk brukte (Matvaretabellen for korpus)", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-gulrot"));
    expect(result.healthScore).not.toBeNull();
    expect(result.healthScoreSources.some((source) => source.id === "src-matvaretabellen")).toBe(
      true,
    );
  });
});

describe("dedupeNutrientEvidence", () => {
  const proteinFrom = (id: string, value: number) =>
    ({
      id,
      subjectType: "ingredient",
      subjectId: "ing-test",
      dimension: "health",
      value,
      valueUnit: "g_protein",
      valueBasis: "per_100g",
      confidence: 0.7,
      source: {
        id: "src",
        sourceType: "other",
        title: "X",
        retrievedAt: "2026-06-28T00:00:00.000Z",
        retrievalMethod: "manual",
        reliabilityTier: "unknown",
      },
    }) as unknown as EvidenceItem;

  it("beholder det FØRSTE beviset for et næringsstoff (korpus vinner over admin)", () => {
    const corpus = proteinFrom("ev-corpus", 5);
    const admin = proteinFrom("ev-admin", 9);
    const deduped = dedupeNutrientEvidence([corpus, admin]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0]?.id).toBe("ev-corpus");
  });

  it("beholder ulike næringsstoffer", () => {
    const protein = proteinFrom("ev-1", 5);
    const fiber = {
      ...proteinFrom("ev-2", 3),
      valueUnit: "g_fiber",
    } as unknown as EvidenceItem;
    expect(dedupeNutrientEvidence([protein, fiber])).toHaveLength(2);
  });

  it("kollapser sukker-aliasene (g_total_sugar/g_sugar) til ett næringsstoff, korpus-kanonisk vinner", () => {
    const sugar = (id: string, unit: string, value: number) =>
      ({
        id,
        subjectType: "ingredient",
        subjectId: "ing-test",
        dimension: "health",
        value,
        valueUnit: unit,
        valueBasis: "per_100g",
        confidence: 0.7,
        source: {
          id: "src",
          sourceType: "other",
          title: "X",
          retrievedAt: "2026-06-28T00:00:00.000Z",
          retrievalMethod: "manual",
          reliabilityTier: "unknown",
        },
      }) as unknown as EvidenceItem;
    // Korpus sender kanonisk g_total_sugar FØRST, så legacy g_sugar, så admin g_total_sugar sist.
    const deduped = dedupeNutrientEvidence([
      sugar("ev-corpus-total", "g_total_sugar", 4),
      sugar("ev-corpus-legacy", "g_sugar", 4),
      sugar("ev-admin", "g_total_sugar", 9),
    ]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0]?.id).toBe("ev-corpus-total");
  });

  it("beholder alltid ikke-tall-bevis", () => {
    const descriptive = {
      id: "ev-desc",
      subjectType: "ingredient",
      subjectId: "ing-test",
      dimension: "health",
      confidence: 0.5,
      source: {
        id: "src",
        sourceType: "other",
        title: "X",
        retrievedAt: "2026-06-28T00:00:00.000Z",
        retrievalMethod: "manual",
        reliabilityTier: "unknown",
      },
    } as unknown as EvidenceItem;
    expect(dedupeNutrientEvidence([descriptive, descriptive])).toHaveLength(2);
  });
});

describe("distinctNutritionSourceTags", () => {
  it("mapper korpus-bevis til Matvaretabellen-merket", () => {
    const tags = distinctNutritionSourceTags([
      nutritionEvidence({
        id: "src-mvt-1",
        sourceRecordId: "src-matvaretabellen",
        title: "Matvaretabellen 2024",
      }),
    ]);
    expect(tags).toHaveLength(1);
    expect(tags[0]?.id).toBe("src-matvaretabellen");
  });

  it("bevarer admin-innlagt kilde (ingen sourceRecordId), så den ikke feilattribueres", () => {
    const tags = distinctNutritionSourceTags([
      nutritionEvidence({ id: "src-admin-1", title: "Admin-bekreftet næring" }),
    ]);
    expect(tags).toHaveLength(1);
    expect(tags[0]?.id).toBe("src-admin-1");
    expect(tags[0]?.title).toBe("Admin-bekreftet næring");
  });

  it("deduper kilder og kan kombinere korpus + admin", () => {
    const mvt = (id: string) =>
      nutritionEvidence({ id, sourceRecordId: "src-matvaretabellen", title: "Matvaretabellen" });
    const tags = distinctNutritionSourceTags([
      mvt("src-mvt-a"),
      mvt("src-mvt-b"),
      nutritionEvidence({ id: "src-admin-1", title: "Admin" }),
    ]);
    expect(tags.map((t) => t.id).sort()).toEqual(["src-admin-1", "src-matvaretabellen"]);
  });
});

describe("kajennepepper låner næring fra Chilipulver (ADR 0129)", () => {
  it("viser lånt næring (per_100g) med «lånt»-merking på kajennepepper", () => {
    const kajenne = publishedIngredients.find((i) => i.id === "ing-kajennepepper");
    expect(kajenne).toBeDefined();
    // Tetthet lånt fra chilipulverets teskje (0,6 g/ml) – gir riktige gram i oppskriftslinjer.
    expect(kajenne!.densityGramPerMl).toBe(0.6);
    const nutrition = publishedIngredientNutrition(kajenne!);
    // De lånte admin-bevisene union-es inn → næringstabellen er ikke tom.
    expect(nutrition.evidence.length).toBeGreaterThan(0);
    const kcal = nutrition.evidence.find((e) => e.valueUnit === "kcal");
    expect(kcal).toBeDefined();
    expect(kcal!.notes ?? "").toContain("Lånt");
  });
});

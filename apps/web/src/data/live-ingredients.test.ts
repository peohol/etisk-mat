import { afterEach, describe, expect, it } from "vitest";
import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  deriveLiveIngredientDimensions,
  getLiveIngredientDetail,
  getLiveIngredients,
} from "./live-ingredients";

describe("getLiveIngredients", () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    restore("SUPABASE_URL", originalUrl);
    restore("SUPABASE_SERVICE_ROLE_KEY", originalKey);
  });

  it("returnerer not_configured når Supabase-miljøvariablene mangler", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const result = await getLiveIngredients();
    expect(result.status).toBe("not_configured");
  });

  it("getLiveIngredientDetail returnerer not_configured uten miljøvariabler", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const result = await getLiveIngredientDetail("havregryn");
    expect(result.status).toBe("not_configured");
  });
});

function restore(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

/** En testingrediens fra Matvaretabellen-korpuset (vi trenger bare en gyldig `Ingredient`). */
function ingredient(id: string): Ingredient {
  const found = matvaretabellenImport.ingredients.find((item) => item.id === id);
  if (!found) throw new Error(`Mangler testingrediens ${id}`);
  return found;
}

/** Et minimalt, gyldig `EvidenceItem` for routing-testene (kilde-felter er likegyldige her). */
function evidence(partial: {
  id: string;
  dimension: EvidenceItem["dimension"];
  valueUnit: string;
  valueBasis: string;
  value: number;
  sourceId?: string;
  sourceTitle?: string;
}): EvidenceItem {
  return {
    id: partial.id,
    subjectType: "ingredient",
    subjectId: "ing-test",
    dimension: partial.dimension,
    claim: `${partial.valueUnit}: ${partial.value} (${partial.valueBasis})`,
    value: partial.value,
    valueUnit: partial.valueUnit,
    valueBasis: partial.valueBasis,
    confidence: 0.7,
    source: {
      id: partial.sourceId ?? "src-x",
      sourceType: "other",
      title: partial.sourceTitle ?? "Kilde",
      retrievedAt: "2026-06-28T00:00:00.000Z",
      retrievalMethod: "manual",
      reliabilityTier: "unknown",
    },
  } as unknown as EvidenceItem;
}

describe("deriveLiveIngredientDimensions – routing per dimensjon (Fase 5)", () => {
  it("ruter health-bevis (per_100g) inn i næringstabellen", () => {
    const dims = deriveLiveIngredientDimensions(ingredient("ing-mvt-gulrot"), [
      evidence({
        id: "ev-protein",
        dimension: "health",
        valueUnit: "g_protein",
        valueBasis: "per_100g",
        value: 5,
      }),
    ]);
    expect(dims.evidence.map((e) => e.valueUnit)).toContain("g_protein");
  });

  it("ruter price-bevis (per_kg) til prisvisningen og holder det UTE av næringstabellen", () => {
    const dims = deriveLiveIngredientDimensions(ingredient("ing-mvt-gulrot"), [
      evidence({
        id: "ev-price",
        dimension: "price",
        valueUnit: "nok",
        valueBasis: "per_kg",
        value: 24,
        sourceId: "src-admin-pris",
        sourceTitle: "Admin-bekreftet pris",
      }),
    ]);
    expect(dims.priceView?.nokPerKg).toBe(24);
    // Admin-kilden bevares (ikke feilattribuert til Kassalapp).
    expect(dims.priceView?.source?.id).toBe("src-admin-pris");
    // Prisbeviset skal ikke lekke inn i næringstabellen.
    expect(dims.evidence).toHaveLength(0);
  });

  it("konverterer per_100g-pris til kr/kg", () => {
    const dims = deriveLiveIngredientDimensions(ingredient("ing-mvt-gulrot"), [
      evidence({
        id: "ev-price",
        dimension: "price",
        valueUnit: "nok",
        valueBasis: "per_100g",
        value: 2.4,
      }),
    ]);
    expect(dims.priceView?.nokPerKg).toBeCloseTo(24);
  });

  it("gir tom/ærlig tilstand uten bevis (ingen skår, ingen pris)", () => {
    const dims = deriveLiveIngredientDimensions(ingredient("ing-mvt-gulrot"), []);
    expect(dims.evidence).toEqual([]);
    expect(dims.healthScore).toBeNull();
    expect(dims.priceView).toBeNull();
    expect(dims.impact.environmentScore).toBeNull();
    // Gulrot er en plante → dyrevelferd er ikke relevant.
    expect(dims.impact.welfareApplicable).toBe(false);
  });

  // Regresjonsvakt for «ingenting vises»-feilen: en live ingrediens skal få en miljøskår fra de
  // admin-godkjente miljøbevisene (samme fem P&N-per-kg-enheter godkjenningen materialiserer). Selve
  // union-en av `ingredient_admin_evidence` skjer i `getLiveIngredientDetail` (krever Supabase); her
  // låser vi at derive-stien FAKTISK skårer miljø fra slike bevis når de først er med.
  it("gir en miljøskår fra godkjente miljøbevis (P&N-per-kg)", () => {
    const ing = ingredient("ing-mvt-gulrot");
    const envUnits: ReadonlyArray<readonly [string, number]> = [
      ["kg_co2e", 0.7],
      ["m2_land", 0.5],
      ["l_water_scarcity", 20],
      ["g_so2e", 3],
      ["g_po4e", 1.5],
    ];
    const items = envUnits.map(
      ([valueUnit, value], index) =>
        ({
          ...evidence({
            id: `ev-env-${index}`,
            dimension: "environment",
            valueUnit,
            valueBasis: "per_kg",
            value,
          }),
          subjectId: ing.id,
        }) as EvidenceItem,
    );
    const dims = deriveLiveIngredientDimensions(ing, items);
    expect(dims.impact.environmentScore).not.toBeNull();
    expect(dims.impact.environmentScore?.dimension).toBe("environment");
  });
});

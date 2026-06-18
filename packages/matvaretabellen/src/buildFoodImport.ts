import { AttributeProvenance, EvidenceItem } from "@etisk-mat/domain";
import { buildAcquiredRow } from "./acquireFood";
import {
  NUTRIENT_MAPPING,
  attributeUnitText,
  physicalUnitLabel,
  type NutrientMappingEntry,
} from "./nutrientMapping";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
  NUTRITION_CONFIDENCE,
  NUTRITION_SCORE_DIMENSION,
  resolvePortionMassFacts,
} from "./mapFood";
import type { ApiFood } from "./api";
import type { RawFood } from "./rawSchema";

/**
 * Bygger KILDE-RENT næringsbevis fra en valgt Matvaretabellen-matvare for en VILKÅRLIG ingrediens-id
 * (ADR 0099, fase 3c). Brukes når en admin velger en Matvaretabellen-kandidat for en ufullstendig
 * ingrediens (f.eks. «ing-limesaft»): vi henter de ni næringsverdiene + masse-faktatall fra matvaren
 * og knytter dem til DEN EKSISTERENDE ingrediens-id-en, slik at den tomme siden fylles uten å lage en
 * ny `ing-mvt-*` eller røre den guardede `matvaretabellenImport`-bunten.
 *
 * Alle bevis bærer `src-matvaretabellen` (kilde-renhet) – nøyaktig samme mekanisme som korpus-
 * mappingen (`mapFood`), bare parameterisert på ingrediens-id. Skrives til den pipeline-lokale
 * fullførings-bevisbunten (NB: ALDRI inn i `matvaretabellenImport.evidence`).
 */

export interface FoodCompletionEvidence {
  evidence: EvidenceItem[];
  attributeProvenance: AttributeProvenance[];
  densityGramPerMl?: number;
  gramPerPiece?: number;
}

/** "ing-limesaft" + "g_protein" → "ev-compl-ing-limesaft-g-protein" (mønster-gyldig id). */
function evidenceKey(prefix: string, ingredientId: string, suffix: string): string {
  return `${prefix}-${ingredientId}-${suffix.toLowerCase().replace(/_/g, "-")}`;
}

/** Henter rå tallverdi + enhet for én mappingoppføring fra den validerte råmatvaren. */
function resolveRawValue(raw: RawFood, entry: NutrientMappingEntry): { quantity: number; unit: string } {
  const { source } = entry;
  if (source.kind === "topLevel") {
    const measured = raw[source.field];
    return { quantity: measured.quantity, unit: measured.unit };
  }
  const constituent = raw.constituents.find((c) => c.nutrientId === source.nutrientId);
  if (constituent === undefined) {
    throw new Error(`Matvare ${raw.foodId} mangler konstituent «${source.nutrientId}».`);
  }
  return { quantity: constituent.quantity, unit: constituent.unit };
}

export function buildFoodCompletionEvidence(
  food: ApiFood,
  ingredientId: string,
  retrievedAt: string,
): FoodCompletionEvidence {
  const row = buildAcquiredRow(food, retrievedAt);
  const { raw } = row;
  const source = {
    id: `srcm-compl-${ingredientId}`,
    sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
    sourceType: "database" as const,
    title: MATVARETABELLEN_TITLE,
    url: MATVARETABELLEN_FOODS_ENDPOINT,
    publisher: MATVARETABELLEN_PUBLISHER,
    retrievedAt,
    retrievalMethod: "api" as const,
    reliabilityTier: "high" as const,
    sourceVersion: "nb/foods.json (uversjonert API; se snapshotHash)",
    snapshotHash: row.snapshotHash,
    license: MATVARETABELLEN_LICENSE,
    notes:
      `Admin-valgt matvarekode ${raw.foodId} («${raw.foodName}») → ${ingredientId} (ufullstendig-` +
      "ingrediens-kø, ADR 0099). Kontrollert kilde (kun nutrition); Matvaretabellen oppgis som kilde.",
  };

  const evidence: EvidenceItem[] = [];
  const attributeProvenance: AttributeProvenance[] = [];
  for (const entry of NUTRIENT_MAPPING) {
    const { quantity, unit } = resolveRawValue(raw, entry);
    if (unit !== entry.matvaretabellenUnit) {
      throw new Error(
        `Uventet enhet for ${entry.valueUnit} i matvare ${raw.foodId}: fikk «${unit}», forventet «${entry.matvaretabellenUnit}».`,
      );
    }
    const evidenceId = evidenceKey("ev-compl", ingredientId, entry.valueUnit);
    evidence.push(
      EvidenceItem.parse({
        id: evidenceId,
        subjectType: "ingredient",
        subjectId: ingredientId,
        claim:
          `${entry.label}: ${quantity} ${physicalUnitLabel(entry.valueUnit)} per 100 g ` +
          `(${MATVARETABELLEN_TITLE}, matvare ${raw.foodId})`,
        dimension: NUTRITION_SCORE_DIMENSION,
        value: quantity,
        valueUnit: entry.valueUnit,
        valueBasis: "per_100g",
        source,
        confidence: NUTRITION_CONFIDENCE,
        retrievedAt,
      }),
    );
    attributeProvenance.push(
      AttributeProvenance.parse({
        id: evidenceKey("attr-compl", ingredientId, entry.valueUnit),
        subjectType: "ingredient",
        subjectId: ingredientId,
        attribute: `nutrition.per100g.${entry.valueUnit}`,
        value: quantity,
        valueUnit: attributeUnitText(entry.valueUnit),
        evidenceIds: [evidenceId],
        confidence: NUTRITION_CONFIDENCE,
        createdAt: retrievedAt,
      }),
    );
  }

  const result: FoodCompletionEvidence = { evidence, attributeProvenance };
  for (const fact of resolvePortionMassFacts(row.portions)) {
    if (fact.field === "densityGramPerMl") result.densityGramPerMl = fact.value;
    if (fact.field === "gramPerPiece") result.gramPerPiece = fact.value;
  }
  return result;
}

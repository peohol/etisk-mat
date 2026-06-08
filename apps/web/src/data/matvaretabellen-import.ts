// Sammenstilt, lesbar visning av den kontrollerte Matvaretabellen-testimporten for admin/dev-siden
// `/admin/matvaretabellen-import`.
//
// Importen selv (snapshot-fixture + mapping) bor i pakken `@etisk-mat/matvaretabellen`, slik at både
// worker og web kan lese den uten at web importerer fra en annen app. Dette laget gjør INGEN
// nettverkskall, ingen DB, ingen publisering – det bare leser de ferdig mappede objektene og bygger
// en visningsstruktur (+ to demoer: kildegaten og næringsaggregatoren). Se
// docs/source-policy/reviews/matvaretabellen.md.

import { Recipe, type EvidenceValueUnit, type SourceDimension } from "@etisk-mat/domain";
import {
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_TITLE,
  NUTRIENT_MAPPING,
  buildMatvaretabellenImportProvenanceRun,
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
  type NutrientMappingEntry,
  type RawFood,
} from "@etisk-mat/matvaretabellen";
import {
  assessEvidenceSourceApproval,
  estimateRecipeNutrientsPerServing,
  type NutrientUnit,
} from "@etisk-mat/scoring";
import { sourceAssessments, sourceRecords } from "./sources";

const HAVREGRYN_ID = "ing-mvt-havregryn";
const TS = "2026-06-08T00:00:00.000Z";

/** Oppsummeringstall + kildemetadata for hele testimporten. */
export const importSummary = {
  ingredientCount: matvaretabellenImport.ingredients.length,
  evidenceCount: matvaretabellenImport.evidence.length,
  attributeProvenanceCount: matvaretabellenImport.attributeProvenance.length,
  source: MATVARETABELLEN_TITLE,
  sourceRecordId: matvaretabellenTestSnapshot._meta.sourceRecordId,
  retrievedAt: matvaretabellenTestSnapshot._meta.retrievedAt,
  isFullImport: matvaretabellenTestSnapshot._meta.isFullImport,
  endpoint: matvaretabellenTestSnapshot._meta.endpoint,
  license: matvaretabellenTestSnapshot._meta.license,
  attribution: matvaretabellenTestSnapshot._meta.attribution,
  locale: matvaretabellenTestSnapshot._meta.locale,
} as const;

// --- Per-ingrediens visning -------------------------------------------------------------------

/** Én rad i næringspanelet per ingrediens. */
export interface NutrientRow {
  valueUnit: EvidenceValueUnit;
  label: string;
  valuePer100g: number | undefined;
  evidenceId: string | undefined;
  /** Matvaretabellens egen kildekode for verdien (analytisk opprinnelse/metode). */
  mvtSourceId: string;
  mvtSourceDescription: string | undefined;
  confidence: number | undefined;
  hasAttributeProvenance: boolean;
}

export interface IngredientReview {
  ingredientId: string;
  canonicalName: string;
  matvaretabellenName: string;
  foodId: string;
  category: string;
  status: string;
  isExampleData: boolean;
  rationale: string;
  snapshotHash: string;
  retrievedAt: string;
  nutrients: NutrientRow[];
}

const snapshotRowByFoodId = new Map(
  matvaretabellenTestSnapshot.rows.map((row) => [row.raw.foodId, row] as const),
);

/** Matvaretabellens `sourceId` for en mappingoppføring, hentet fra rå-snapshotet. */
function rawSourceIdFor(raw: RawFood, entry: NutrientMappingEntry): string {
  if (entry.source.kind === "topLevel") {
    return raw[entry.source.field].sourceId;
  }
  const { nutrientId } = entry.source;
  return raw.constituents.find((c) => c.nutrientId === nutrientId)?.sourceId ?? "—";
}

function buildIngredientReview(row: (typeof matvaretabellenImport.rows)[number]): IngredientReview {
  const snapshotRow = snapshotRowByFoodId.get(row.selection.foodId);
  const evidenceByUnit = new Map(row.evidence.map((e) => [e.valueUnit, e] as const));
  const attributeEvidenceIds = new Set(row.attributeProvenance.flatMap((a) => a.evidenceIds));

  const nutrients: NutrientRow[] = NUTRIENT_MAPPING.map((entry) => {
    const evidence = evidenceByUnit.get(entry.valueUnit);
    const mvtSourceId = snapshotRow ? rawSourceIdFor(snapshotRow.raw, entry) : "—";
    return {
      valueUnit: entry.valueUnit,
      label: entry.label,
      valuePer100g: evidence?.value,
      evidenceId: evidence?.id,
      mvtSourceId,
      mvtSourceDescription: matvaretabellenTestSnapshot._meta.sourceCodes[mvtSourceId],
      confidence: evidence?.confidence,
      hasAttributeProvenance: evidence !== undefined && attributeEvidenceIds.has(evidence.id),
    };
  });

  return {
    ingredientId: row.ingredient.id,
    canonicalName: row.ingredient.canonicalName,
    matvaretabellenName: snapshotRow?.raw.foodName ?? "—",
    foodId: row.selection.foodId,
    category: row.ingredient.category,
    status: row.ingredient.status,
    isExampleData: row.ingredient.isExampleData,
    rationale: row.selection.rationale,
    snapshotHash: snapshotRow?.snapshotHash ?? "—",
    retrievedAt: snapshotRow?.retrievedAt ?? row.ingredient.createdAt,
    nutrients,
  };
}

export const ingredientReviews: IngredientReview[] = matvaretabellenImport.rows.map(buildIngredientReview);

// --- Felles kilde-/provenance-panel -----------------------------------------------------------

const firstEvidence = matvaretabellenImport.evidence[0];

export const provenancePanel = {
  title: MATVARETABELLEN_TITLE,
  publisher: MATVARETABELLEN_PUBLISHER,
  license: matvaretabellenTestSnapshot._meta.license,
  attribution: matvaretabellenTestSnapshot._meta.attribution,
  retrievalMethod: firstEvidence?.source.retrievalMethod ?? "api",
  reliabilityTier: firstEvidence?.source.reliabilityTier ?? "high",
  sourceVersion: firstEvidence?.source.sourceVersion ?? "—",
  caveats: sourceAssessments.find((a) => a.sourceRecordId === "src-matvaretabellen")?.caveats ?? [],
} as const;

// --- Provenance-kjøring (sporing) -------------------------------------------------------------

// Importen kan spores som ÉN ProvenanceRun (generell type `source_import`). Vi bygger den her bare
// for visning/sporing – ingen skriving, ingen DB. Persistens skjer i repository-laget (egen flyt).
const provenanceRun = buildMatvaretabellenImportProvenanceRun();

export const provenanceRunView = {
  id: provenanceRun.id,
  runType: provenanceRun.runType,
  status: provenanceRun.status,
  createdBy: provenanceRun.createdBy,
  startedAt: provenanceRun.startedAt,
  inputHash: provenanceRun.inputHash,
  outputHash: provenanceRun.outputHash,
  evidenceCount: provenanceRun.evidenceIds.length,
  sourceCount: provenanceRun.sourceIds.length,
} as const;

// --- Kildegate-demo (ADR 0022) ----------------------------------------------------------------

const sourceRecordsById = new Map(sourceRecords.map((record) => [record.id, record] as const));

function gateFor(dimension: SourceDimension) {
  return assessEvidenceSourceApproval({
    evidence: matvaretabellenImport.evidence,
    sourceRecordsById,
    requiredDimension: dimension,
  });
}

/** `nutrition` skal passere (Matvaretabellen er approved + full for nutrition). */
export const nutritionGate = gateFor("nutrition");
/** `environment` skal IKKE passere (kilden er ikke godkjent for den dimensjonen). */
export const environmentGate = gateFor("environment");

// --- Næringsaggregator-demo (sanity check, ikke en brukerrettet oppskrift) --------------------

export interface AggregatorDemoRow {
  label: string;
  valueUnit: EvidenceValueUnit;
  per100g: number | undefined;
  perServing: number | undefined;
}

export interface AggregatorDemo {
  grams: number;
  servings: number;
  complete: boolean;
  rows: AggregatorDemoRow[];
}

function buildHavregrynDemo(): AggregatorDemo | undefined {
  const havregryn = matvaretabellenImport.ingredients.find((i) => i.id === HAVREGRYN_ID);
  if (havregryn === undefined) return undefined;

  const grams = 100;
  const servings = 1;
  const recipe = Recipe.parse({
    id: "recipe-mvt-demo",
    title: "Sanity check: 100 g havregryn",
    slug: "mvt-havregryn-demo",
    servings,
    ingredients: [
      {
        ingredientId: HAVREGRYN_ID,
        displayQuantity: grams,
        displayUnit: "g",
        canonicalQuantity: grams,
        canonicalUnit: "g",
        optional: false,
      },
    ],
    steps: ["Intern sanity check – ikke en brukerrettet oppskrift."],
    source: { id: "srcm-mvt-demo", sourceType: "manual_entry", title: "Intern demo", retrievedAt: TS },
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });

  const havregrynEvidence = matvaretabellenImport.evidence.filter((e) => e.subjectId === HAVREGRYN_ID);
  const per100gByUnit = new Map(havregrynEvidence.map((e) => [e.valueUnit, e.value] as const));
  const result = estimateRecipeNutrientsPerServing({
    recipe,
    ingredientsById: new Map([[HAVREGRYN_ID, havregryn]]),
    evidenceByIngredientId: new Map([[HAVREGRYN_ID, havregrynEvidence]]),
  });

  function perServingFor(unit: EvidenceValueUnit): number | undefined {
    if (unit === "kcal" || unit === "kJ") return result.energyPerServing[unit]?.amountPerServing;
    const nutrient = result.nutrientsPerServing[unit as NutrientUnit];
    return nutrient?.gramsPerServing;
  }

  const rows: AggregatorDemoRow[] = NUTRIENT_MAPPING.map((entry) => ({
    label: entry.label,
    valueUnit: entry.valueUnit,
    per100g: per100gByUnit.get(entry.valueUnit),
    perServing: perServingFor(entry.valueUnit),
  }));

  return { grams, servings, complete: result.complete, rows };
}

export const havregrynDemo: AggregatorDemo | undefined = buildHavregrynDemo();

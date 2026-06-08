import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  type IngredientCategory,
} from "@etisk-mat/domain";
import {
  NUTRIENT_MAPPING,
  attributeUnitText,
  physicalUnitLabel,
  type NutrientMappingEntry,
} from "./nutrientMapping";
import type { RawFood, Snapshot, SnapshotRow } from "./rawSchema";

/**
 * Mapping fra Matvaretabellen-råstruktur (test-snapshot) til domeneobjekter.
 *
 * - rå matvare → `Ingredient` (kildebasert testdata, status `needs_review`, IKKE eksempeldata)
 * - hver mappet næringsverdi → `EvidenceItem` (per 100 g, dimensjon `health`, med `SourceMetadata`)
 * - hver mappet næringsverdi → `AttributeProvenance` som knytter faktatallet til sitt `EvidenceItem`
 *
 * VIKTIG om dimensjon: `EvidenceItem.dimension` er en `ScoreDimension` (helse/miljø/…), ikke en
 * `SourceDimension`. Næringstall er INPUTDATA til helseskår og bæres derfor som `health` – det er
 * også dimensjonen `estimateRecipeNutrientsPerServing` leser. KILDE-godkjenningen skjer separat mot
 * `SourceDimension` `"nutrition"` (se testene som kaller `assessEvidenceSourceApproval`). `"nutrition"`
 * finnes ikke i `ScoreDimension`, så det kan ikke settes på `EvidenceItem.dimension`.
 */

// --- Delte konstanter for kildeattribusjon (Matvaretabellen er godkjent KUN for nutrition) ---
export const MATVARETABELLEN_SOURCE_RECORD_ID = "src-matvaretabellen";
export const MATVARETABELLEN_TITLE = "Matvaretabellen";
export const MATVARETABELLEN_PUBLISHER = "Mattilsynet, Helsedirektoratet og Universitetet i Oslo";
export const MATVARETABELLEN_FOODS_ENDPOINT = "https://www.matvaretabellen.no/api/nb/foods.json";
export const MATVARETABELLEN_LICENSE =
  "Bruk tillatt med kildeangivelse (matvaretabellen.no/api); mellomlagring tillatt.";
/** Høy, men ikke absolutt: offisiell kilde, men mapping og utgave bør reviewes før publisering. */
export const NUTRITION_CONFIDENCE = 0.85;
/** ScoreDimension som næringstall bæres som (se modul-doc over). */
export const NUTRITION_SCORE_DIMENSION = "health" as const;

/**
 * Eksplisitt utvalg: hvilken Matvaretabellen-matvare som mappes til hvilken `Ingredient`. Ved
 * tvetydige treff er den mest generiske/rå basisvaren valgt; `rationale` dokumenterer valget. Dette
 * utvalget er selve "mappingreviewet" for testimporten og skal reviewes før en større import.
 */
export interface IngredientSelection {
  readonly foodId: string;
  readonly ingredientId: string;
  readonly slug: string;
  readonly canonicalName: string;
  readonly category: IngredientCategory;
  readonly rationale: string;
}

export const INGREDIENT_SELECTION: readonly IngredientSelection[] = [
  {
    foodId: "05.003",
    ingredientId: "ing-mvt-havregryn",
    slug: "havregryn",
    canonicalName: "Havregryn",
    category: "korn",
    rationale: "Generisk havregryn; valgt framfor «økologiske» og sammensatte produkter.",
  },
  {
    foodId: "06.036",
    ingredientId: "ing-mvt-gulrot",
    slug: "gulrot",
    canonicalName: "Gulrot",
    category: "grønnsak",
    rationale: "Rå norsk gulrot (basisvare); valgt framfor kokt, importert og fryst.",
  },
  {
    foodId: "06.184",
    ingredientId: "ing-mvt-rode-linser",
    slug: "rode-linser",
    canonicalName: "Røde linser",
    category: "belgfrukt",
    rationale: "Tørre røde linser (basisvare); valgt framfor hermetisk.",
  },
  {
    foodId: "06.704",
    ingredientId: "ing-mvt-tofu",
    slug: "tofu",
    canonicalName: "Tofu",
    category: "annet",
    rationale:
      "Naturell tofu; valgt framfor røkt og silke. Bearbeidet soyaprodukt uten egen kategori → «annet».",
  },
  {
    foodId: "08.235",
    ingredientId: "ing-mvt-rapsolje",
    slug: "rapsolje",
    canonicalName: "Rapsolje",
    category: "fett_olje",
    rationale: "Generisk rapsolje; valgt framfor merkevare (kaldpresset).",
  },
];

const SELECTION_BY_FOOD_ID = new Map(INGREDIENT_SELECTION.map((s) => [s.foodId, s] as const));

/** "05.003" → "05-003" og "g_protein" → "g-protein", for lesbare, mønster-gyldige id-er. */
function foodKey(foodId: string): string {
  return foodId.replace(/\./g, "-");
}
function unitKey(valueUnit: string): string {
  return valueUnit.toLowerCase().replace(/_/g, "-");
}

/** Henter rå tallverdi + enhet + Matvaretabellen-kildekode for én mappingoppføring. */
function resolveRawValue(
  raw: RawFood,
  entry: NutrientMappingEntry,
): { quantity: number; unit: string; mvtSourceId: string } {
  if (entry.source.kind === "topLevel") {
    const measured = raw[entry.source.field];
    return { quantity: measured.quantity, unit: measured.unit, mvtSourceId: measured.sourceId };
  }
  const { nutrientId } = entry.source;
  const constituent = raw.constituents.find((c) => c.nutrientId === nutrientId);
  if (constituent === undefined) {
    throw new Error(`Snapshot for matvare ${raw.foodId} mangler konstituent "${nutrientId}".`);
  }
  return { quantity: constituent.quantity, unit: constituent.unit, mvtSourceId: constituent.sourceId };
}

/** Felles `SourceMetadata` for alle bevis fra samme matvare-snapshot (samme rad/hash). */
function buildSourceMetadata(row: SnapshotRow, selection: IngredientSelection): unknown {
  const { raw } = row;
  return {
    id: `srcm-mvt-${foodKey(raw.foodId)}`,
    sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
    sourceType: "database",
    title: MATVARETABELLEN_TITLE,
    url: MATVARETABELLEN_FOODS_ENDPOINT,
    publisher: MATVARETABELLEN_PUBLISHER,
    retrievedAt: row.retrievedAt,
    retrievalMethod: "api",
    reliabilityTier: "high",
    sourceVersion: "nb/foods.json (uversjonert API; se snapshotHash)",
    snapshotHash: row.snapshotHash,
    license: MATVARETABELLEN_LICENSE,
    notes:
      `Matvarekode ${raw.foodId} («${raw.foodName}») → ${selection.ingredientId}. ` +
      "Kontrollert test-snapshot fra godkjent kilde (kun nutrition); ikke fullimport. " +
      "Matvaretabellen oppgis som kilde.",
  };
}

/** Resultatet av å mappe én snapshot-rad. */
export interface RowImport {
  selection: IngredientSelection;
  ingredient: Ingredient;
  evidence: EvidenceItem[];
  attributeProvenance: AttributeProvenance[];
}

function mapRow(row: SnapshotRow): RowImport {
  const { raw } = row;
  const selection = SELECTION_BY_FOOD_ID.get(raw.foodId);
  if (selection === undefined) {
    throw new Error(`Ingen ingrediens-mapping for matvarekode ${raw.foodId}.`);
  }
  const source = buildSourceMetadata(row, selection);

  const evidence: EvidenceItem[] = [];
  const attributeProvenance: AttributeProvenance[] = [];
  const evidenceIds: string[] = [];

  for (const entry of NUTRIENT_MAPPING) {
    const { quantity, unit, mvtSourceId } = resolveRawValue(raw, entry);
    if (unit !== entry.matvaretabellenUnit) {
      throw new Error(
        `Uventet enhet for ${entry.valueUnit} i matvare ${raw.foodId}: fikk "${unit}", ` +
          `forventet "${entry.matvaretabellenUnit}".`,
      );
    }

    const evidenceId = `ev-mvt-${foodKey(raw.foodId)}-${unitKey(entry.valueUnit)}`;
    evidence.push(
      EvidenceItem.parse({
        id: evidenceId,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        claim:
          `${entry.label}: ${quantity} ${physicalUnitLabel(entry.valueUnit)} per 100 g ` +
          `(${MATVARETABELLEN_TITLE}, matvare ${raw.foodId})`,
        dimension: NUTRITION_SCORE_DIMENSION,
        value: quantity,
        valueUnit: entry.valueUnit,
        valueBasis: "per_100g",
        source,
        confidence: NUTRITION_CONFIDENCE,
        retrievedAt: row.retrievedAt,
        notes: `Matvaretabellen-kildekode for verdien: ${mvtSourceId}.`,
      }),
    );
    evidenceIds.push(evidenceId);

    attributeProvenance.push(
      AttributeProvenance.parse({
        id: `attr-mvt-${foodKey(raw.foodId)}-${unitKey(entry.valueUnit)}`,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        attribute: `nutrition.per100g.${entry.valueUnit}`,
        value: quantity,
        valueUnit: attributeUnitText(entry.valueUnit),
        evidenceIds: [evidenceId],
        confidence: NUTRITION_CONFIDENCE,
        createdAt: row.retrievedAt,
        notes: `Importert næringsverdi fra ${MATVARETABELLEN_TITLE} (matvare ${raw.foodId}).`,
      }),
    );
  }

  const ingredient = Ingredient.parse({
    id: selection.ingredientId,
    canonicalName: selection.canonicalName,
    slug: selection.slug,
    category: selection.category,
    description:
      `Kildebasert testimport fra ${MATVARETABELLEN_TITLE} (matvarekode ${raw.foodId}: ` +
      `«${raw.foodName}»). Næringsverdier per 100 g. ${selection.rationale}`,
    evidenceIds,
    status: "needs_review",
    isExampleData: false,
    createdAt: row.retrievedAt,
    updatedAt: row.retrievedAt,
  });

  return { selection, ingredient, evidence, attributeProvenance };
}

export interface MatvaretabellenImport {
  rows: RowImport[];
  ingredients: Ingredient[];
  evidence: EvidenceItem[];
  attributeProvenance: AttributeProvenance[];
}

/** Mapper hele test-snapshotet til validerte domeneobjekter. Kaster ved manglende mapping/enhetsavvik. */
export function mapSnapshotToImport(snapshot: Snapshot): MatvaretabellenImport {
  const rows = snapshot.rows.map(mapRow);
  return {
    rows,
    ingredients: rows.map((r) => r.ingredient),
    evidence: rows.flatMap((r) => r.evidence),
    attributeProvenance: rows.flatMap((r) => r.attributeProvenance),
  };
}

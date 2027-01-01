import { SourceMetadata, type EvidenceValueUnit } from "@etisk-mat/domain";
import {
  NUTRIENT_MAPPING,
  OPTIONAL_NUTRIENT_MAPPING,
  type NutrientMappingEntry,
} from "./nutrientMapping";
import type { RawFood, SnapshotRow } from "./rawSchema";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";
import { VITAMIN_A_RE_ID, vitaminAReOf, vitaminASnapshot } from "./vitaminARe";

/** Ett næringstall lest ut av rådataen, i våre enheter per 100 g. */
export interface NutrientValue {
  valueUnit: EvidenceValueUnit;
  label: string;
  quantity: number;
  /** Hvor tallet står i kilden, og hvordan det er regnet om. */
  notes: string;
  /** Satt når tallet ikke står i raden, men er hentet for seg. Beviset peker da på den hentingen. */
  source?: SourceMetadata;
}

/**
 * En næringstabell en matvare kan hentes fra. Radene lagres på samme form ({@link SnapshotRow}) med kildens
 * egne koder og enheter; tabellen vet hvordan tallene leses og hva kilden heter. Matvaretabellen er
 * hovedkilden. USDA brukes bare når den mangler matvaren (#941).
 */
export interface NutritionTable {
  readonly sourceRecordId: string;
  readonly title: string;
  /** Skiller id-ene på bevisene mellom tabellene. */
  readonly idPrefix: string;
  /** Det agenten skriver foran matvarekoden, f.eks. «mvt:». */
  readonly lookupPrefix: string;
  /** Sikkerheten tallene lagres med når matvaren er samme matvare som ingrediensen. */
  readonly confidence: number;
  /** Tallene raden har. Et tall kilden mangler, utelates; mangler et påkrevd tall, kastes en feil. */
  nutrients(raw: RawFood): NutrientValue[];
  /** `SourceMetadata` for alle bevis fra samme rad. */
  sourceMetadata(row: SnapshotRow, ingredientId: string, key: string): unknown;
}

/** Høy, men ikke absolutt: offisiell kilde, men mapping og utgave bør reviewes før publisering. */
export const NUTRITION_CONFIDENCE = 0.85;

/** Verdien for én mappingoppføring i Matvaretabellens råstruktur, eller `undefined` når den mangler. */
function measuredValue(raw: RawFood, { source }: NutrientMappingEntry) {
  return source.kind === "topLevel"
    ? raw[source.field]
    : raw.constituents.find((item) => item.nutrientId === source.nutrientId);
}

/** Det som er likt for alt som hentes fra Matvaretabellens API. */
const MATVARETABELLEN_SOURCE = {
  sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
  sourceType: "database",
  title: MATVARETABELLEN_TITLE,
  url: MATVARETABELLEN_FOODS_ENDPOINT,
  publisher: MATVARETABELLEN_PUBLISHER,
  retrievalMethod: "api",
  reliabilityTier: "high",
  sourceVersion: "nb/foods.json (uversjonert API; se snapshotHash)",
  license: MATVARETABELLEN_LICENSE,
} as const;

const VITAMIN_A_SOURCE = SourceMetadata.parse({
  ...MATVARETABELLEN_SOURCE,
  ...vitaminASnapshot,
  id: "srcm-mvt-vitamin-a-re",
  notes:
    "Vitamin A i RE for matvarene i Matvaretabellen, hentet for seg til rader som manglet tallet (#846). " +
    "Matvaretabellen oppgis som kilde.",
});

export const MATVARETABELLEN_TABLE: NutritionTable = {
  sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
  title: MATVARETABELLEN_TITLE,
  idPrefix: "mvt",
  lookupPrefix: "mvt:",
  confidence: NUTRITION_CONFIDENCE,
  nutrients(raw) {
    const read = (entry: NutrientMappingEntry, required: boolean): NutrientValue[] => {
      const inRow = measuredValue(raw, entry);
      const isVitaminARe =
        entry.source.kind === "constituent" && entry.source.nutrientId === VITAMIN_A_RE_ID;
      const supplement = inRow === undefined && isVitaminARe ? vitaminAReOf(raw.foodId) : undefined;
      const measured = inRow ?? supplement;
      if (measured === undefined) {
        // Tilsatt sukker og mikronæring (ADR 0100) varierer mellom matvarer. Et tall som mangler, er aldri 0.
        if (!required) return [];
        const id = entry.source.kind === "constituent" ? entry.source.nutrientId : "";
        throw new Error(`Snapshot for matvare ${raw.foodId} mangler konstituent "${id}".`);
      }
      if (measured.unit !== entry.matvaretabellenUnit) {
        throw new Error(
          `Uventet enhet for ${entry.valueUnit} i matvare ${raw.foodId}: fikk "${measured.unit}", ` +
            `forventet "${entry.matvaretabellenUnit}".`,
        );
      }
      return [
        {
          valueUnit: entry.valueUnit,
          label: entry.label,
          quantity: measured.quantity,
          notes: `Matvaretabellen-kildekode for verdien: ${measured.sourceId}.`,
          ...(supplement ? { source: VITAMIN_A_SOURCE } : {}),
        },
      ];
    };
    return [
      ...NUTRIENT_MAPPING.flatMap((entry) => read(entry, true)),
      ...OPTIONAL_NUTRIENT_MAPPING.flatMap((entry) => read(entry, false)),
    ];
  },
  sourceMetadata: ({ raw, retrievedAt, snapshotHash }, ingredientId, key) => ({
    ...MATVARETABELLEN_SOURCE,
    id: `srcm-mvt-${key}`,
    retrievedAt,
    snapshotHash,
    notes:
      `Matvarekode ${raw.foodId} («${raw.foodName}») → ${ingredientId}. ` +
      "Kontrollert test-snapshot fra godkjent kilde (kun nutrition); ikke fullimport. " +
      "Matvaretabellen oppgis som kilde.",
  }),
};

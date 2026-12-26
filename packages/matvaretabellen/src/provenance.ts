import { AttributeProvenance, EvidenceItem, Ingredient, ProvenanceRun } from "@etisk-mat/domain";
import { MATVARETABELLEN_SOURCE_RECORD_ID, MATVARETABELLEN_TITLE } from "./sourceInfo";
import type { MatvaretabellenImport } from "./mapFood";
import type { Snapshot } from "./rawSchema";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "./snapshot";
import { computeSnapshotHash } from "./snapshotHash";

/**
 * ProvenanceRun-støtte for den kontrollerte Matvaretabellen-testimporten.
 *
 * Importen kan spores som ÉN konkret kjøring av den generelle, kilde-agnostiske typen `source_import`
 * (ikke en Matvaretabellen-spesifikk run-type – kildekonteksten ligger i notes/inputHash/outputHash).
 * Rene funksjoner: ingen nettverk, ingen DB. `attach`-funksjonen muterer ikke originalen.
 */

/** Stabil id for testimport-kjøringen (lesbar fixture-id). */
export const MATVARETABELLEN_IMPORT_RUN_ID = "run-mvt-test-import";

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

/**
 * Deterministisk hash av selve INPUTET (kildesnapshotet): hvilke matvarer + deres innholdshasher.
 * Stabil på tvers av kjøringer så lenge kildedataene er uendret.
 */
export function computeImportInputHash(snapshot: Snapshot = matvaretabellenTestSnapshot): string {
  const rows = snapshot.rows
    .map((row) => ({ foodId: row.raw.foodId, snapshotHash: row.snapshotHash }))
    .sort((a, b) => a.foodId.localeCompare(b.foodId));
  return computeSnapshotHash(rows);
}

/**
 * Deterministisk hash av de PRODUSERTE domeneobjektene: sorterte id-er, snapshot-hasher,
 * kilde-id og antall. Ingen ustabil rekkefølge eller tilfeldige verdier.
 */
export function computeImportOutputHash(
  data: MatvaretabellenImport = matvaretabellenImport,
): string {
  return computeSnapshotHash({
    sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
    ingredientIds: sortedUnique(data.ingredients.map((i) => i.id)),
    evidenceIds: sortedUnique(data.evidence.map((e) => e.id)),
    attributeProvenanceIds: sortedUnique(data.attributeProvenance.map((a) => a.id)),
    snapshotHashes: sortedUnique(data.evidence.map((e) => e.source.snapshotHash ?? "")),
    counts: {
      ingredients: data.ingredients.length,
      evidence: data.evidence.length,
      attributeProvenance: data.attributeProvenance.length,
    },
  });
}

export interface BuildImportRunOptions {
  /** Overstyr kjørings-id (standard `MATVARETABELLEN_IMPORT_RUN_ID`). */
  runId?: string;
  /** Overstyr tidsstempel (standard snapshotets `retrievedAt`). */
  startedAt?: string;
}

/**
 * Bygger en gyldig `ProvenanceRun` (type `source_import`, status `succeeded`) for testimporten.
 * `succeeded` krever `outputHash`; den settes deterministisk fra de produserte objektene.
 */
export function buildMatvaretabellenImportProvenanceRun(
  data: MatvaretabellenImport = matvaretabellenImport,
  snapshot: Snapshot = matvaretabellenTestSnapshot,
  options: BuildImportRunOptions = {},
): ProvenanceRun {
  const startedAt = options.startedAt ?? snapshot._meta.retrievedAt;
  const notes =
    `Kontrollert testimport fra ${MATVARETABELLEN_TITLE} (kilde ${MATVARETABELLEN_SOURCE_RECORD_ID}); ` +
    `kun nutrition. ${data.ingredients.length} ingredienser, ${data.evidence.length} EvidenceItem, ` +
    `${data.attributeProvenance.length} AttributeProvenance. Ikke fullimport, ingen runtime-API, ` +
    "ingen live Supabase.";

  return ProvenanceRun.parse({
    id: options.runId ?? MATVARETABELLEN_IMPORT_RUN_ID,
    runType: "source_import",
    status: "succeeded",
    createdBy: "system",
    startedAt,
    completedAt: startedAt,
    inputHash: computeImportInputHash(snapshot),
    outputHash: computeImportOutputHash(data),
    // `evidenceIds`/`sourceIds` holdes bevisst TOMME. Kjøringen skrives FØR bevis/snapshot, og
    // Supabase-ProvenanceRun-repoet referansesjekker disse mot eksisterende rader – populerte
    // forover-referanser her ville gitt en FK-syklus (run → bevis → run). Koblingen run↔entitet
    // bæres i stedet av `provenanceRunId` på hver entitet; bevis-id-ene inngår dessuten i den
    // deterministiske outputHash-en, og antallene ligger i `notes`.
    notes,
  });
}

/** De importerte objektene med `provenanceRunId` satt (flate arrays, klare for persistering). */
export interface AttachedMatvaretabellenImport {
  ingredients: Ingredient[];
  evidence: EvidenceItem[];
  attributeProvenance: AttributeProvenance[];
}

/**
 * Returnerer en NY kopi av importen der `provenanceRunId` er satt på hver Ingredient, EvidenceItem og
 * AttributeProvenance. Originalen mutereres ikke; hvert objekt re-valideres mot domeneskjemaet.
 */
export function attachProvenanceRunToMatvaretabellenImport(
  data: MatvaretabellenImport,
  provenanceRunId: string,
): AttachedMatvaretabellenImport {
  return {
    ingredients: data.ingredients.map((ingredient) =>
      Ingredient.parse({ ...ingredient, provenanceRunId }),
    ),
    evidence: data.evidence.map((evidence) => EvidenceItem.parse({ ...evidence, provenanceRunId })),
    attributeProvenance: data.attributeProvenance.map((attribute) =>
      AttributeProvenance.parse({ ...attribute, provenanceRunId }),
    ),
  };
}

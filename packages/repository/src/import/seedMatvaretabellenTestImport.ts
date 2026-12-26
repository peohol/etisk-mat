// Seed-/forberedelsesfunksjon for den kontrollerte Matvaretabellen-testimporten.
//
// Bygger de validerte domeneobjektene (kilde-record, snapshots, ProvenanceRun, ingredienser/bevis/
// attributt-provenance), KOBLER dem til kjøringen, og skriver dem via de injiserte repository-portene
// i avhengighetstrygg rekkefølge. Funksjonen er ren mht. nettverk: den gjør INGEN API-/nettverkskall
// selv – all skriving går via de oppgitte repositoryene (in-memory i enhetstest, `pg`-backede
// Supabase-repositoryer mot ephemeral Postgres i integrasjonstest). Den skriver KUN de 5
// snapshot-ingrediensene, publiserer ingenting, og endrer ikke skåringsformler.
//
// IDer: produksjonsskjemaet bruker `uuid`-kolonner. Testimporten har lesbare fixture-id-er, så en
// `mapId` kan remappe ALLE id-er + referanser til deterministiske UUID-er (UUIDv5) før lagring.
// Standard er identitet (for in-memory, der UUID ikke kreves). Se ADR 0025.

import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  SourceMetadata,
  SourceRecord,
} from "@etisk-mat/domain";
import {
  buildMatvaretabellenImportProvenanceRun,
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
  type MatvaretabellenImport,
} from "@etisk-mat/matvaretabellen";
import type { Repository } from "../types";
import { createFixtureIdToUuidMapper, identityIdMapper, type IdMapper } from "./idMapping";
import {
  persistMatvaretabellenImport,
  type MatvaretabellenImportData,
  type MatvaretabellenImportRepositories,
  type PersistMatvaretabellenResult,
} from "./matvaretabellen";

// --- ID-mapping (fixture-id → deterministisk UUID) ---
// Bor i ./idMapping (delt med eksempeloppskrift-seeden og eksportert fra pakkens index).
// Re-eksporteres her for eksisterende importpunkter.
export { createFixtureIdToUuidMapper, identityIdMapper };
export type { IdMapper };

// --- Bygging + remapping av importobjektene ---

/** Den godkjente Matvaretabellen-kilden (KUN nutrition), slik den finnes i kilderegisteret. */
function buildMatvaretabellenSourceRecord(timestamp: string): SourceRecord {
  return SourceRecord.parse({
    id: MATVARETABELLEN_SOURCE_RECORD_ID,
    title: MATVARETABELLEN_TITLE,
    sourceType: "database",
    publisher: MATVARETABELLEN_PUBLISHER,
    url: MATVARETABELLEN_FOODS_ENDPOINT,
    license: MATVARETABELLEN_LICENSE,
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "periodic",
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

/** De distinkte kilde-snapshotene importen viser til (ett per matvare). */
function distinctSourceSnapshots(data: MatvaretabellenImport): SourceMetadata[] {
  const byId = new Map<string, SourceMetadata>();
  for (const evidence of data.evidence) {
    if (!byId.has(evidence.source.id)) {
      byId.set(evidence.source.id, evidence.source);
    }
  }
  return [...byId.values()];
}

function remapSourceRecord(record: SourceRecord, mapId: IdMapper): SourceRecord {
  return SourceRecord.parse({ ...record, id: mapId(record.id) });
}

function remapSourceSnapshot(meta: SourceMetadata, mapId: IdMapper): SourceMetadata {
  return SourceMetadata.parse({
    ...meta,
    id: mapId(meta.id),
    sourceRecordId: meta.sourceRecordId !== undefined ? mapId(meta.sourceRecordId) : undefined,
  });
}

function remapIngredient(ingredient: Ingredient, mapId: IdMapper, runId: string): Ingredient {
  return Ingredient.parse({
    ...ingredient,
    id: mapId(ingredient.id),
    evidenceIds: ingredient.evidenceIds.map(mapId),
    provenanceRunId: runId,
  });
}

function remapEvidence(evidence: EvidenceItem, mapId: IdMapper, runId: string): EvidenceItem {
  return EvidenceItem.parse({
    ...evidence,
    id: mapId(evidence.id),
    subjectId: evidence.subjectId !== undefined ? mapId(evidence.subjectId) : undefined,
    source: remapSourceSnapshot(evidence.source, mapId),
    provenanceRunId: runId,
  });
}

function remapAttributeProvenance(
  attribute: AttributeProvenance,
  mapId: IdMapper,
  runId: string,
): AttributeProvenance {
  return AttributeProvenance.parse({
    ...attribute,
    id: mapId(attribute.id),
    subjectId: mapId(attribute.subjectId),
    evidenceIds: attribute.evidenceIds.map(mapId),
    sourceIds: attribute.sourceIds.map(mapId),
    provenanceRunId: runId,
  });
}

// --- Forberedelse (ren; ingen I/O) ---

/** Ferdig forberedte, (eventuelt) remappede objekter klare for skriving. */
export interface PreparedMatvaretabellenImport {
  sourceRecord: SourceRecord;
  sourceSnapshots: SourceMetadata[];
  provenanceRun: ProvenanceRun;
  importData: MatvaretabellenImportData;
  /** `sourceRecordId` alle bevis peker på (etter remapping). */
  expectedSourceRecordId: string;
  /** ProvenanceRun-id (etter remapping). */
  runId: string;
}

export interface PrepareMatvaretabellenOptions {
  /** Map hver fixture-id (entitets-id-er + referanser) til en lagrings-id. Standard: identitet. */
  mapId?: IdMapper;
  /**
   * Begrens importsettet til KUN disse ingrediens-id-ene (i lagrings-/remappet form) + deres FK-lukning
   * (bevis, attributt-provenance, kilde-snapshots). Brukes av `projectPublishedRecipe` (ADR 0172) til å
   * FK-grunnlegge kun ingrediensene ÉN oppskrift faktisk trenger, i stedet for hele korpuset – da går
   * en «gjør synlig»-projisering fra tusenvis av sekvensielle skrivinger (timeout-fare) til noen titalls.
   * `undefined` = hele korpuset (full-seeden). Ukjente id-er ignoreres stille (den delte
   * invariantsjekken fanger en oppskriftslinje som peker på en ingrediens som ikke ble grunnlagt).
   */
  retainIngredientIds?: ReadonlySet<string>;
}

/**
 * Bygger og (eventuelt) remapper hele importsettet UTEN å skrive noe. Kobler `provenanceRunId` på
 * alle entiteter. Ren funksjon – ingen nettverk, ingen DB. Når `retainIngredientIds` er satt, smalnes
 * settet til de oppgitte ingrediensene + FK-lukningen deres.
 */
export function prepareMatvaretabellenTestImport(
  options: PrepareMatvaretabellenOptions = {},
): PreparedMatvaretabellenImport {
  const mapId = options.mapId ?? identityIdMapper;
  const data = matvaretabellenImport;
  const baseRun = buildMatvaretabellenImportProvenanceRun();
  const timestamp = matvaretabellenTestSnapshot._meta.retrievedAt;

  const runId = mapId(baseRun.id);
  const provenanceRun = ProvenanceRun.parse({ ...baseRun, id: runId });

  const sourceRecord = remapSourceRecord(buildMatvaretabellenSourceRecord(timestamp), mapId);
  const sourceSnapshots = distinctSourceSnapshots(data).map((meta) =>
    remapSourceSnapshot(meta, mapId),
  );

  const importData: MatvaretabellenImportData = {
    ingredients: data.ingredients.map((ingredient) => remapIngredient(ingredient, mapId, runId)),
    evidence: data.evidence.map((evidence) => remapEvidence(evidence, mapId, runId)),
    attributeProvenance: data.attributeProvenance.map((attribute) =>
      remapAttributeProvenance(attribute, mapId, runId),
    ),
  };

  const narrowed = narrowImportToIngredients(
    importData,
    sourceSnapshots,
    options.retainIngredientIds,
  );

  return {
    sourceRecord,
    sourceSnapshots: narrowed.sourceSnapshots,
    provenanceRun,
    importData: narrowed.importData,
    expectedSourceRecordId: sourceRecord.id,
    runId,
  };
}

/**
 * Smalner et (remappet) importsett til KUN de oppgitte ingrediensene + FK-lukningen deres: bevisene
 * ingrediensene/attributt-provenansen refererer, attributt-provenansen for ingrediensene, og kilde-
 * snapshotene disse igjen peker på. Beholder invariantene `persistMatvaretabellenImport` håndhever
 * (alle refererte `evidenceIds` finnes i settet). `retain === undefined` returnerer settet uendret.
 */
function narrowImportToIngredients(
  importData: MatvaretabellenImportData,
  sourceSnapshots: SourceMetadata[],
  retain: ReadonlySet<string> | undefined,
): { importData: MatvaretabellenImportData; sourceSnapshots: SourceMetadata[] } {
  if (retain === undefined) return { importData, sourceSnapshots };

  const keptIngredients = importData.ingredients.filter((ingredient) => retain.has(ingredient.id));
  const keptAttributeProvenance = importData.attributeProvenance.filter((attribute) =>
    retain.has(attribute.subjectId),
  );

  // Alle bevis ingrediensene ELLER attributt-provenansen viser til må være med (harde FK-er +
  // invariantsjekken i persist). Mass-beviset ligger f.eks. utenfor ingrediensens nærings-`evidenceIds`,
  // men refereres av attributt-provenansen – union-en fanger det.
  const keptEvidenceIds = new Set<string>();
  for (const ingredient of keptIngredients) {
    for (const evidenceId of ingredient.evidenceIds) keptEvidenceIds.add(evidenceId);
  }
  for (const attribute of keptAttributeProvenance) {
    for (const evidenceId of attribute.evidenceIds) keptEvidenceIds.add(evidenceId);
  }
  const keptEvidence = importData.evidence.filter((evidence) => keptEvidenceIds.has(evidence.id));

  const keptSnapshotIds = new Set<string>();
  for (const evidence of keptEvidence) keptSnapshotIds.add(evidence.source.id);
  for (const attribute of keptAttributeProvenance) {
    for (const sourceId of attribute.sourceIds) keptSnapshotIds.add(sourceId);
  }
  const keptSnapshots = sourceSnapshots.filter((snapshot) => keptSnapshotIds.has(snapshot.id));

  return {
    importData: {
      ingredients: keptIngredients,
      evidence: keptEvidence,
      attributeProvenance: keptAttributeProvenance,
    },
    sourceSnapshots: keptSnapshots,
  };
}

// --- Seeding (skriver via injiserte repositoryer) ---

/** Repositoryene seed-funksjonen trenger (importportene + kilde-record/snapshot/kjøring). */
export interface MatvaretabellenSeedRepositories extends MatvaretabellenImportRepositories {
  sourceRecords: Repository<SourceRecord>;
  provenanceRuns: Repository<ProvenanceRun>;
  sourceSnapshots: Repository<SourceMetadata>;
}

export interface SeedMatvaretabellenResult {
  prepared: PreparedMatvaretabellenImport;
  persist: PersistMatvaretabellenResult;
}

/**
 * Seeder kilde-record + snapshots og skriver deretter testimporten via `persistMatvaretabellenImport`
 * (run → bevis → attributt-provenance → ingrediens). Idempotent: alt skrives med `upsert`.
 *
 * Rekkefølge er bevisst (jf. Supabase-repositoryenes referansesjekk):
 *  1. SourceRecord (kilden persist refererer; opprettes ikke av persist selv).
 *  2. SourceSnapshots (EvidenceItem-repoet validerer mot lagret snapshot før beviset skrives).
 *  3. persist: ProvenanceRun → EvidenceItem → AttributeProvenance → Ingredient.
 */
export async function seedMatvaretabellenTestImport(
  repositories: MatvaretabellenSeedRepositories,
  options: PrepareMatvaretabellenOptions = {},
): Promise<SeedMatvaretabellenResult> {
  const prepared = prepareMatvaretabellenTestImport(options);
  // Ved et smalnet sett kan enkelte snapshots falle bort; vi skriver kun de gjenværende (under).

  await repositories.sourceRecords.upsert(prepared.sourceRecord);
  for (const snapshot of prepared.sourceSnapshots) {
    await repositories.sourceSnapshots.upsert(snapshot);
  }

  const persist = await persistMatvaretabellenImport(prepared.importData, repositories, {
    provenanceRun: prepared.provenanceRun,
    expectedSourceRecordId: prepared.expectedSourceRecordId,
  });

  return { prepared, persist };
}

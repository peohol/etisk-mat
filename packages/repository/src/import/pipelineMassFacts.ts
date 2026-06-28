// Persistens-orchestrator for masse-faktatall-belegg fra pipelinen (ADR 0084).
//
// Pipelinen skriver tetthet/standardvekt + kilde (EvidenceItem + AttributeProvenance) til fil
// (`mass-facts/<ingredientId>.json`, ADR 0084). Denne funksjonen skriver det SAMME belegget til
// repository-laget i avhengighetstrygg rekkefølge, slik at det kan persisteres til Supabase (verifisert
// mot ephemeral Postgres) uten å koble til en live database. Lagringsuavhengig: tar inn `Repository<T>`-
// porter (in-memory i test, `pg`-backede Supabase-repoer i integrasjonstest).
//
// Avgrensning: skriver IKKE ingredienser (de persisteres av sitt eget steg/flyt). Belegget refererer
// eksisterende ingredienser via `AttributeProvenance.subjectId` (polymorf, ikke-FK). SourceRecord-ene
// (src-matvaretabellen / src-fao-infoods-density) finnes i kilderegisteret og seedes herfra (remappet).

import {
  AttributeProvenance,
  EvidenceItem,
  SourceMetadata,
  type SourceRecord,
} from "@etisk-mat/domain";
import { findSourceRecord } from "@etisk-mat/sources";
import type { Repository } from "../types";
import { identityIdMapper, type IdMapper } from "./idMapping";
import { persistPhase, type SeedPhaseResult } from "./matvaretabellen";

/** Masse-faktatall-belegg (bevis + attributt-provenance) som skal persisteres. */
export interface PipelineMassFactsData {
  evidence: readonly EvidenceItem[];
  attributeProvenance: readonly AttributeProvenance[];
}

/** Repositoryene orchestratoren skriver til (kilde-record/snapshot + bevis + attributt-provenance). */
export interface PipelineMassFactsRepositories {
  sourceRecords: Repository<SourceRecord>;
  sourceSnapshots: Repository<SourceMetadata>;
  evidence: Repository<EvidenceItem>;
  attributeProvenance: Repository<AttributeProvenance>;
}

export interface PersistPipelineMassFactsOptions {
  /** Valider og kontroller uten å skrive noe. Standard `false`. */
  dryRun?: boolean;
  /** Map fixture-id-er (+ referanser) til lagrings-id-er (UUID for Supabase). Standard: identitet. */
  mapId?: IdMapper;
}

export interface PersistPipelineMassFactsResult {
  dryRun: boolean;
  phases: SeedPhaseResult<string>[];
  caveats: string[];
  errors: string[];
}

function remapSnapshot(meta: SourceMetadata, mapId: IdMapper): SourceMetadata {
  return SourceMetadata.parse({
    ...meta,
    id: mapId(meta.id),
    sourceRecordId: meta.sourceRecordId !== undefined ? mapId(meta.sourceRecordId) : undefined,
  });
}

function remapEvidence(evidence: EvidenceItem, mapId: IdMapper): EvidenceItem {
  return EvidenceItem.parse({
    ...evidence,
    id: mapId(evidence.id),
    subjectId: evidence.subjectId !== undefined ? mapId(evidence.subjectId) : undefined,
    source: remapSnapshot(evidence.source, mapId),
  });
}

function remapAttributeProvenance(
  attribute: AttributeProvenance,
  mapId: IdMapper,
): AttributeProvenance {
  return AttributeProvenance.parse({
    ...attribute,
    id: mapId(attribute.id),
    subjectId: mapId(attribute.subjectId),
    evidenceIds: attribute.evidenceIds.map(mapId),
    sourceIds: attribute.sourceIds.map(mapId),
  });
}

/**
 * Persisterer masse-faktatall-belegg via repository-portene. Seeder kilde-records + snapshots FØR
 * bevis/attributt-provenance (EvidenceItem-repoet validerer mot lagret snapshot; jf. ADR 0013/0025).
 * Idempotent (`upsert`). Validerings-/referansefeil rapporteres i `errors` uten å skrive (dry-run-trygt).
 */
export async function persistPipelineMassFacts(
  data: PipelineMassFactsData,
  repositories: PipelineMassFactsRepositories,
  options: PersistPipelineMassFactsOptions = {},
): Promise<PersistPipelineMassFactsResult> {
  const dryRun = options.dryRun ?? false;
  const mapId = options.mapId ?? identityIdMapper;
  const caveats: string[] = [];
  const errors: string[] = [];

  // Kilde-records seedes fra kilderegisteret (originale id-er), remappet til lagrings-id.
  // Et masse-faktatall UTEN registrert kilde (`source.sourceRecordId`) er ikke tillatt – da ville et
  // snapshot blitt skrevet med `source_record_id = null`, og kilde-gaten i EvidenceItem-repoet
  // håndhever ikke godkjenning uten en kilde. «Ingen påstand uten kilde»: feil, skriv ingenting.
  const originalSourceRecordIds = new Set<string>();
  for (const item of data.evidence) {
    if (item.source.sourceRecordId === undefined) {
      errors.push(
        `EvidenceItem «${item.id}» mangler source.sourceRecordId; masse-faktatall må peke på en registrert kilde.`,
      );
      continue;
    }
    originalSourceRecordIds.add(item.source.sourceRecordId);
  }
  const sourceRecords: SourceRecord[] = [];
  for (const originalId of originalSourceRecordIds) {
    const record = findSourceRecord(originalId);
    if (record === undefined) {
      errors.push(`Kilden «${originalId}» finnes ikke i kilderegisteret (@etisk-mat/sources).`);
      continue;
    }
    sourceRecords.push({ ...record, id: mapId(record.id) });
  }

  // Remap bevis + attributt-provenance, og trekk ut de distinkte kilde-snapshotene.
  const evidence = data.evidence.map((item) => remapEvidence(item, mapId));
  const attributeProvenance = data.attributeProvenance.map((ap) =>
    remapAttributeProvenance(ap, mapId),
  );
  const snapshotsById = new Map<string, SourceMetadata>();
  for (const item of evidence) {
    if (!snapshotsById.has(item.source.id)) snapshotsById.set(item.source.id, item.source);
  }
  const sourceSnapshots = [...snapshotsById.values()];

  // Kryssreferanse: hver `evidenceId` på attributt-provenance må peke på et bevis i settet, og hver
  // `sourceId` må peke på et kilde-snapshot som faktisk persisteres. Uten sourceId-sjekken ville en
  // «dangling» sourceId gitt suksess in-memory, men kastet i Supabase ETTER at kilder/snapshots/bevis
  // var skrevet – i strid med «feil → skriv ingenting»-kontrakten.
  const evidenceIds = new Set(evidence.map((item) => item.id));
  const snapshotIds = new Set(sourceSnapshots.map((snapshot) => snapshot.id));
  for (const ap of attributeProvenance) {
    for (const evidenceId of ap.evidenceIds) {
      if (!evidenceIds.has(evidenceId)) {
        errors.push(
          `AttributeProvenance «${ap.id}» refererer EvidenceItem «${evidenceId}» som ikke er i belegget.`,
        );
      }
    }
    for (const sourceId of ap.sourceIds) {
      if (!snapshotIds.has(sourceId)) {
        errors.push(
          `AttributeProvenance «${ap.id}» refererer kilde-snapshot «${sourceId}» som ikke persisteres.`,
        );
      }
    }
  }

  const writeEnabled = !dryRun && errors.length === 0;
  if (errors.length > 0) {
    caveats.push("Feil oppdaget – ingenting ble skrevet (se errors).");
  }
  if (dryRun) caveats.push("Dry-run: validert og kontrollert, men ingenting skrevet.");

  // Rekkefølge: SourceRecord → SourceSnapshot → EvidenceItem → AttributeProvenance.
  const phases: SeedPhaseResult<string>[] = [
    await persistPhase(
      "sourceRecord" as const,
      sourceRecords,
      repositories.sourceRecords,
      writeEnabled,
    ),
    await persistPhase(
      "sourceSnapshot" as const,
      sourceSnapshots,
      repositories.sourceSnapshots,
      writeEnabled,
    ),
    await persistPhase("evidence" as const, evidence, repositories.evidence, writeEnabled),
    await persistPhase(
      "attributeProvenance" as const,
      attributeProvenance,
      repositories.attributeProvenance,
      writeEnabled,
    ),
  ];

  return { dryRun, phases, caveats, errors };
}

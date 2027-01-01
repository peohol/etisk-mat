import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  SourceMetadata,
  SourceRecord,
  isFixtureId,
  isUuid,
} from "@etisk-mat/domain";
import {
  computeImportOutputHash,
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
} from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import {
  createFixtureIdToUuidMapper,
  prepareMatvaretabellenTestImport,
  seedMatvaretabellenTestImport,
  type MatvaretabellenSeedRepositories,
} from "./seedMatvaretabellenTestImport";

// Avledet fra importen, så korpus-vekst (datainnhentingsagenten, ADR 0073) ikke bryter testen.
const EXPECTED_INGREDIENTS = matvaretabellenImport.ingredients.length;
const EXPECTED_EVIDENCE = matvaretabellenImport.evidence.length;
const EXPECTED_ATTRIBUTE_PROVENANCE = matvaretabellenImport.attributeProvenance.length;
// Én kilde per matvare, og én for vitamin A i RE, som er hentet for seg (#846).
const EXPECTED_SNAPSHOTS = matvaretabellenTestSnapshot.rows.length + 1;

function makeRepos(): MatvaretabellenSeedRepositories {
  return {
    ingredients: new InMemoryRepository(Ingredient, { name: "Ingredient" }),
    evidence: new InMemoryRepository(EvidenceItem, { name: "EvidenceItem" }),
    attributeProvenance: new InMemoryRepository(AttributeProvenance, {
      name: "AttributeProvenance",
    }),
    sourceRecords: new InMemoryRepository(SourceRecord, { name: "SourceRecord" }),
    provenanceRuns: new InMemoryRepository(ProvenanceRun, { name: "ProvenanceRun" }),
    sourceSnapshots: new InMemoryRepository(SourceMetadata, { name: "SourceSnapshot" }),
  };
}

describe("createFixtureIdToUuidMapper", () => {
  it("remapper fixture-id-er til stabile UUID-er og lar UUID-er være", () => {
    const mapId = createFixtureIdToUuidMapper();
    const a = mapId("ing-mvt-havregryn");
    const b = mapId("ing-mvt-havregryn");
    expect(isUuid(a)).toBe(true);
    expect(a).toBe(b); // deterministisk innen instans
    expect(mapId("ing-mvt-gulrot")).not.toBe(a); // ulike id-er → ulike UUID-er
    // Stabil på tvers av instanser (fast namespace).
    expect(createFixtureIdToUuidMapper()("ing-mvt-havregryn")).toBe(a);
    // Allerede-UUID beholdes.
    expect(mapId(a)).toBe(a);
  });
});

describe("prepareMatvaretabellenTestImport", () => {
  it("identitets-mapping beholder fixture-id-ene", () => {
    const prepared = prepareMatvaretabellenTestImport();
    expect(prepared.expectedSourceRecordId).toBe("src-matvaretabellen");
    expect(prepared.runId).toBe("run-mvt-test-import");
    expect(isFixtureId(prepared.importData.ingredients[0]!.id)).toBe(true);
    expect(prepared.sourceSnapshots).toHaveLength(EXPECTED_SNAPSHOTS);
  });

  it("uuid-mapping remapper alle id-er og referanser konsistent", () => {
    const prepared = prepareMatvaretabellenTestImport({ mapId: createFixtureIdToUuidMapper() });
    expect(isUuid(prepared.expectedSourceRecordId)).toBe(true);
    expect(isUuid(prepared.runId)).toBe(true);

    const snapshotIds = new Set(prepared.sourceSnapshots.map((s) => s.id));
    for (const snapshot of prepared.sourceSnapshots) {
      expect(isUuid(snapshot.id)).toBe(true);
      expect(snapshot.sourceRecordId).toBe(prepared.expectedSourceRecordId);
    }
    const evidenceIds = new Set(prepared.importData.evidence.map((e) => e.id));
    for (const evidence of prepared.importData.evidence) {
      expect(isUuid(evidence.id)).toBe(true);
      expect(snapshotIds.has(evidence.source.id)).toBe(true); // bevis → seedet snapshot
      expect(evidence.source.sourceRecordId).toBe(prepared.expectedSourceRecordId);
      expect(evidence.provenanceRunId).toBe(prepared.runId);
    }
    for (const ingredient of prepared.importData.ingredients) {
      expect(isUuid(ingredient.id)).toBe(true);
      expect(ingredient.provenanceRunId).toBe(prepared.runId);
      for (const id of ingredient.evidenceIds) expect(evidenceIds.has(id)).toBe(true);
    }
    for (const attribute of prepared.importData.attributeProvenance) {
      expect(attribute.provenanceRunId).toBe(prepared.runId);
      for (const id of attribute.evidenceIds) expect(evidenceIds.has(id)).toBe(true);
    }
  });
});

describe("seedMatvaretabellenTestImport (in-memory)", () => {
  it("seeder kilde + snapshots og skriver hele importen sporet som én kjøring", async () => {
    const repos = makeRepos();
    const { prepared, persist } = await seedMatvaretabellenTestImport(repos, {
      mapId: createFixtureIdToUuidMapper(),
    });

    expect(persist.errors).toEqual([]);
    expect(persist.wrote).toBe(true);
    expect(persist.provenanceRunId).toBe(prepared.runId);

    expect(await repos.provenanceRuns.list()).toHaveLength(1);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_INGREDIENTS);
    expect(await repos.evidence.list()).toHaveLength(EXPECTED_EVIDENCE);
    expect(await repos.attributeProvenance.list()).toHaveLength(EXPECTED_ATTRIBUTE_PROVENANCE);
    expect(await repos.sourceSnapshots.list()).toHaveLength(EXPECTED_SNAPSHOTS);

    for (const ingredient of await repos.ingredients.list()) {
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.status).not.toBe("published");
      expect(ingredient.isExampleData).toBe(false);
      expect(ingredient.provenanceRunId).toBe(prepared.runId);
    }
    for (const evidence of await repos.evidence.list()) {
      expect(evidence.source.sourceRecordId).toBe(prepared.expectedSourceRecordId);
      expect(evidence.provenanceRunId).toBe(prepared.runId);
    }
    for (const attribute of await repos.attributeProvenance.list()) {
      expect(attribute.provenanceRunId).toBe(prepared.runId);
    }

    const run = await repos.provenanceRuns.getById(prepared.runId);
    expect(run.runType).toBe("source_import");
    expect(run.status).toBe("succeeded");
    expect(run.outputHash).toBe(computeImportOutputHash());
  });

  it("er idempotent: ny seeding oppdaterer i stedet for å duplisere", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    await seedMatvaretabellenTestImport(repos, { mapId });
    const second = await seedMatvaretabellenTestImport(repos, { mapId });

    expect(second.persist.errors).toEqual([]);
    for (const phase of second.persist.phases) {
      expect(phase.created).toBe(0);
      expect(phase.updated).toBe(phase.total);
    }
    expect(await repos.provenanceRuns.list()).toHaveLength(1);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_INGREDIENTS);
    expect(await repos.evidence.list()).toHaveLength(EXPECTED_EVIDENCE);
    expect(await repos.attributeProvenance.list()).toHaveLength(EXPECTED_ATTRIBUTE_PROVENANCE);
  });
});

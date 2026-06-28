import { describe, expect, it } from "vitest";
import { AttributeProvenance, EvidenceItem, SourceMetadata, SourceRecord } from "@etisk-mat/domain";
import { resolveIngredientMassFacts } from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import { persistPipelineMassFacts, type PipelineMassFactsData } from "./pipelineMassFacts";

const TS = "2026-06-15T00:00:00.000Z";

function makeRepos() {
  return {
    sourceRecords: new InMemoryRepository(SourceRecord, { name: "SourceRecord" }),
    sourceSnapshots: new InMemoryRepository(SourceMetadata, { name: "SourceMetadata" }),
    evidence: new InMemoryRepository(EvidenceItem, { name: "EvidenceItem" }),
    attributeProvenance: new InMemoryRepository(AttributeProvenance, {
      name: "AttributeProvenance",
    }),
  };
}

/** Masse-faktatall-belegg for rapsolje (Matvaretabellen, 1 dl = 90 g ⇒ 0,90). */
function rapsoljeMassFacts(): PipelineMassFactsData {
  const resolved = resolveIngredientMassFacts("ing-rapsolje", "Rapsolje", TS);
  if (resolved === undefined) throw new Error("forventet masse-faktatall for rapsolje");
  return { evidence: resolved.evidence, attributeProvenance: resolved.attributeProvenance };
}

describe("persistPipelineMassFacts (in-memory)", () => {
  it("seeder kilde-record + snapshot og skriver bevis + attributt-provenance", async () => {
    const repos = makeRepos();
    const result = await persistPipelineMassFacts(rapsoljeMassFacts(), repos);

    expect(result.errors).toEqual([]);
    expect(result.dryRun).toBe(false);
    // Kilden (src-matvaretabellen) er seedet, snapshotet skrevet, og belegget persistert.
    expect((await repos.sourceRecords.list()).map((r) => r.id)).toContain("src-matvaretabellen");
    expect(await repos.sourceSnapshots.list()).toHaveLength(1);
    expect(await repos.evidence.list()).toHaveLength(1);
    const provenance = await repos.attributeProvenance.list();
    const density = provenance.find((ap) => ap.attribute === "densityGramPerMl");
    expect(density?.value).toBe(0.9);
  });

  it("er idempotent (ny kjøring → updated, ikke duplikat)", async () => {
    const repos = makeRepos();
    await persistPipelineMassFacts(rapsoljeMassFacts(), repos);
    const second = await persistPipelineMassFacts(rapsoljeMassFacts(), repos);
    for (const phase of second.phases) {
      expect(phase.created).toBe(0);
      expect(phase.updated).toBe(phase.total);
    }
    expect(await repos.evidence.list()).toHaveLength(1);
    expect(await repos.attributeProvenance.list()).toHaveLength(1);
  });

  it("dry-run skriver ingenting", async () => {
    const repos = makeRepos();
    const result = await persistPipelineMassFacts(rapsoljeMassFacts(), repos, { dryRun: true });
    expect(result.dryRun).toBe(true);
    expect(await repos.evidence.list()).toHaveLength(0);
    expect(await repos.attributeProvenance.list()).toHaveLength(0);
    expect(result.phases.every((p) => p.skipped === p.total)).toBe(true);
  });

  it("avviser (skriver ingenting) når et bevis mangler sourceRecordId", async () => {
    const repos = makeRepos();
    const base = rapsoljeMassFacts();
    // Fjern source.sourceRecordId fra beviset (gyldig mot skjemaet, men ikke tillatt her).
    const evidence = base.evidence.map((item) =>
      EvidenceItem.parse({ ...item, source: { ...item.source, sourceRecordId: undefined } }),
    );
    const result = await persistPipelineMassFacts({ ...base, evidence }, repos);
    expect(result.errors.some((e) => e.includes("sourceRecordId"))).toBe(true);
    expect(await repos.evidence.list()).toHaveLength(0);
    expect(await repos.sourceSnapshots.list()).toHaveLength(0);
  });

  it("avviser (skriver ingenting) ved en dangling sourceId på attributt-provenance", async () => {
    const repos = makeRepos();
    const base = rapsoljeMassFacts();
    const attributeProvenance = base.attributeProvenance.map((ap) =>
      AttributeProvenance.parse({ ...ap, sourceIds: ["srcm-finnes-ikke"] }),
    );
    const result = await persistPipelineMassFacts({ ...base, attributeProvenance }, repos);
    expect(result.errors.some((e) => e.includes("kilde-snapshot"))).toBe(true);
    expect(await repos.evidence.list()).toHaveLength(0);
    expect(await repos.attributeProvenance.list()).toHaveLength(0);
  });

  it("remapper id-er når mapId oppgis (UUID-lagring)", async () => {
    const repos = makeRepos();
    const mapId = (id: string): string => `uuid:${id}`;
    await persistPipelineMassFacts(rapsoljeMassFacts(), repos, { mapId });
    const evidence = await repos.evidence.list();
    expect(evidence[0]?.id.startsWith("uuid:")).toBe(true);
    expect(evidence[0]?.source.sourceRecordId).toBe("uuid:src-matvaretabellen");
    const provenance = await repos.attributeProvenance.list();
    expect(provenance[0]?.evidenceIds[0]?.startsWith("uuid:")).toBe(true);
  });
});

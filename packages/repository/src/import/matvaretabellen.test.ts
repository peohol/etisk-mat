import { describe, expect, it } from "vitest";
import { AttributeProvenance, EvidenceItem, Ingredient, SourceRecord } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import type { Repository } from "../types";
import { MATVARETABELLEN_SOURCE_RECORD_ID, persistMatvaretabellenImport } from "./matvaretabellen";

const TS = "2026-06-08T00:00:00.000Z";

/** Matvaretabellen-kilden slik den finnes i kilderegisteret (approved + full for nutrition). */
function matvaretabellenSourceRecord(): unknown {
  return {
    id: MATVARETABELLEN_SOURCE_RECORD_ID,
    title: "Matvaretabellen",
    sourceType: "database",
    publisher: "Mattilsynet, Helsedirektoratet og Universitetet i Oslo",
    url: "https://www.matvaretabellen.no/api/",
    license: "Bruk tillatt med kildeangivelse (matvaretabellen.no/api); mellomlagring tillatt.",
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["api"],
    updateCadence: "periodic",
    createdAt: TS,
    updatedAt: TS,
  };
}

async function makeRepos(options: { seedSource?: boolean } = {}) {
  const ingredients = new InMemoryRepository(Ingredient, { name: "Ingredient" });
  const evidence = new InMemoryRepository(EvidenceItem, { name: "EvidenceItem" });
  const attributeProvenance = new InMemoryRepository(AttributeProvenance, { name: "AttributeProvenance" });
  const sourceRecords = new InMemoryRepository(SourceRecord, { name: "SourceRecord" });
  if (options.seedSource !== false) {
    await sourceRecords.save(matvaretabellenSourceRecord());
  }
  return { ingredients, evidence, attributeProvenance, sourceRecords };
}

describe("persistMatvaretabellenImport (in-memory)", () => {
  it("skriver alle 5 ingredienser, alle EvidenceItem og alle AttributeProvenance", async () => {
    const repos = await makeRepos();
    const result = await persistMatvaretabellenImport(matvaretabellenImport, repos);

    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    expect(result.ingredientCount).toBe(5);
    expect(result.evidenceCount).toBe(matvaretabellenImport.evidence.length);
    expect(result.attributeProvenanceCount).toBe(matvaretabellenImport.attributeProvenance.length);

    expect(await repos.ingredients.list()).toHaveLength(5);
    expect(await repos.evidence.list()).toHaveLength(matvaretabellenImport.evidence.length);
    expect(await repos.attributeProvenance.list()).toHaveLength(matvaretabellenImport.attributeProvenance.length);

    for (const phase of result.phases) {
      expect(phase.created).toBe(phase.total);
      expect(phase.updated).toBe(0);
      expect(phase.skipped).toBe(0);
    }
  });

  it("skriver i avhengighetstrygg rekkefølge, og referansene i settet løses opp", async () => {
    const repos = await makeRepos();
    const result = await persistMatvaretabellenImport(matvaretabellenImport, repos);

    expect(result.phases.map((p) => p.entity)).toEqual([
      "evidence",
      "ingredient",
      "attributeProvenance",
    ]);

    // Bevis skrives først, slik at ingrediensenes og attributtenes evidenceIds peker på lagret data.
    const storedEvidenceIds = new Set((await repos.evidence.list()).map((e) => e.id));
    for (const ingredient of await repos.ingredients.list()) {
      for (const id of ingredient.evidenceIds) expect(storedEvidenceIds.has(id)).toBe(true);
    }
    for (const attr of await repos.attributeProvenance.list()) {
      for (const id of attr.evidenceIds) expect(storedEvidenceIds.has(id)).toBe(true);
    }
  });

  it("er idempotent: ny kjøring oppdaterer i stedet for å duplisere", async () => {
    const repos = await makeRepos();
    await persistMatvaretabellenImport(matvaretabellenImport, repos);
    const second = await persistMatvaretabellenImport(matvaretabellenImport, repos);

    expect(second.errors).toEqual([]);
    for (const phase of second.phases) {
      expect(phase.updated).toBe(phase.total);
      expect(phase.created).toBe(0);
    }
    expect(await repos.ingredients.list()).toHaveLength(5);
    expect(await repos.evidence.list()).toHaveLength(matvaretabellenImport.evidence.length);
  });

  it("lagrede ingredienser er needs_review, ikke published, ikke eksempeldata", async () => {
    const repos = await makeRepos();
    await persistMatvaretabellenImport(matvaretabellenImport, repos);
    for (const ingredient of await repos.ingredients.list()) {
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.status).not.toBe("published");
      expect(ingredient.isExampleData).toBe(false);
    }
  });

  it("lagrede EvidenceItem bruker Matvaretabellen som kilde", async () => {
    const repos = await makeRepos();
    await persistMatvaretabellenImport(matvaretabellenImport, repos);
    const stored = await repos.evidence.list();
    expect(stored.length).toBeGreaterThan(0);
    for (const evidence of stored) {
      expect(evidence.source.sourceRecordId).toBe(MATVARETABELLEN_SOURCE_RECORD_ID);
    }
  });

  it("dry-run validerer uten å skrive noe", async () => {
    const repos = await makeRepos();
    const result = await persistMatvaretabellenImport(matvaretabellenImport, repos, { dryRun: true });

    expect(result.dryRun).toBe(true);
    expect(result.wrote).toBe(false);
    expect(result.errors).toEqual([]);
    for (const phase of result.phases) {
      expect(phase.skipped).toBe(phase.total);
      expect(phase.created).toBe(0);
      expect(phase.updated).toBe(0);
    }
    expect(await repos.ingredients.list()).toHaveLength(0);
    expect(await repos.evidence.list()).toHaveLength(0);
    expect(await repos.attributeProvenance.list()).toHaveLength(0);
  });

  it("rapporterer referansefeil og skriver ingenting når kilden mangler", async () => {
    const repos = await makeRepos({ seedSource: false });
    const result = await persistMatvaretabellenImport(matvaretabellenImport, repos);

    expect(result.wrote).toBe(false);
    expect(result.errors.some((e) => e.includes(MATVARETABELLEN_SOURCE_RECORD_ID))).toBe(true);
    expect(await repos.ingredients.list()).toHaveLength(0);
    expect(await repos.evidence.list()).toHaveLength(0);
  });

  it("hopper over referansesjekk med caveat når sourceRecords-repo ikke oppgis", async () => {
    const repos = await makeRepos();
    const result = await persistMatvaretabellenImport(matvaretabellenImport, {
      ingredients: repos.ingredients,
      evidence: repos.evidence,
      attributeProvenance: repos.attributeProvenance,
    });

    expect(result.wrote).toBe(true);
    expect(result.caveats.some((c) => c.toLowerCase().includes("referansesjekk"))).toBe(true);
  });

  it("nekter å skrive en published-tuklet ingrediens (importinvariant)", async () => {
    const repos = await makeRepos();
    const first = matvaretabellenImport.ingredients[0];
    expect(first).toBeDefined();
    if (first === undefined) return;

    const result = await persistMatvaretabellenImport(
      { ingredients: [{ ...first, status: "published" }], evidence: [], attributeProvenance: [] },
      repos,
    );

    expect(result.wrote).toBe(false);
    expect(result.errors.some((e) => e.includes("published"))).toBe(true);
    expect(await repos.ingredients.list()).toHaveLength(0);
  });

  it("rapporterer dangling evidence-referanser og skriver ingenting", async () => {
    const repos = await makeRepos();
    const first = matvaretabellenImport.ingredients[0];
    expect(first).toBeDefined();
    if (first === undefined) return;

    const result = await persistMatvaretabellenImport(
      {
        // Ingrediens med en evidenceId som ikke finnes blant de importerte bevisene.
        ingredients: [{ ...first, evidenceIds: [...first.evidenceIds, "ev-finnes-ikke"] }],
        evidence: matvaretabellenImport.evidence,
        attributeProvenance: [],
      },
      repos,
    );

    expect(result.wrote).toBe(false);
    expect(result.errors.some((e) => e.includes("ev-finnes-ikke"))).toBe(true);
    expect(await repos.ingredients.list()).toHaveLength(0);
    expect(await repos.evidence.list()).toHaveLength(0);
  });

  it("kaster når en repository-operasjon feiler under skriving", async () => {
    const repos = await makeRepos();
    const failingEvidence: Repository<EvidenceItem> = {
      save: () => Promise.reject(new Error("skrivefeil")),
      upsert: () => Promise.reject(new Error("skrivefeil")),
      findById: () => Promise.resolve(null),
      getById: () => Promise.reject(new Error("ikke i bruk")),
      list: () => Promise.resolve([]),
      delete: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    };

    await expect(
      persistMatvaretabellenImport(matvaretabellenImport, { ...repos, evidence: failingEvidence }),
    ).rejects.toThrow("skrivefeil");
  });
});

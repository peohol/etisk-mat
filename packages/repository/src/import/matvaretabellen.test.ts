import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  SourceRecord,
} from "@etisk-mat/domain";
import {
  attachProvenanceRunToMatvaretabellenImport,
  buildMatvaretabellenImportProvenanceRun,
  matvaretabellenImport,
} from "@etisk-mat/matvaretabellen";
import { InMemoryRepository } from "../inMemory";
import type { Repository } from "../types";
import {
  MATVARETABELLEN_SOURCE_RECORD_ID,
  persistMatvaretabellenImport,
  persistPhase,
} from "./matvaretabellen";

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
  const attributeProvenance = new InMemoryRepository(AttributeProvenance, {
    name: "AttributeProvenance",
  });
  const sourceRecords = new InMemoryRepository(SourceRecord, { name: "SourceRecord" });
  const provenanceRuns = new InMemoryRepository(ProvenanceRun, { name: "ProvenanceRun" });
  if (options.seedSource !== false) {
    await sourceRecords.save(matvaretabellenSourceRecord());
  }
  return { ingredients, evidence, attributeProvenance, sourceRecords, provenanceRuns };
}

describe("persistMatvaretabellenImport (in-memory)", () => {
  it("skriver alle ingredienser, alle EvidenceItem og alle AttributeProvenance", async () => {
    const repos = await makeRepos();
    const result = await persistMatvaretabellenImport(matvaretabellenImport, repos);

    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    expect(result.ingredientCount).toBe(matvaretabellenImport.ingredients.length);
    expect(result.evidenceCount).toBe(matvaretabellenImport.evidence.length);
    expect(result.attributeProvenanceCount).toBe(matvaretabellenImport.attributeProvenance.length);

    expect(await repos.ingredients.list()).toHaveLength(matvaretabellenImport.ingredients.length);
    expect(await repos.evidence.list()).toHaveLength(matvaretabellenImport.evidence.length);
    expect(await repos.attributeProvenance.list()).toHaveLength(
      matvaretabellenImport.attributeProvenance.length,
    );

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
      "attributeProvenance",
      "ingredient",
    ]);

    // Ingrediensen skrives sist: finnes den, er resten på plass etter et avbrudd.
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
    expect(await repos.ingredients.list()).toHaveLength(matvaretabellenImport.ingredients.length);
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
    const result = await persistMatvaretabellenImport(matvaretabellenImport, repos, {
      dryRun: true,
    });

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

describe("persistMatvaretabellenImport med ProvenanceRun", () => {
  function buildAttached() {
    const run = buildMatvaretabellenImportProvenanceRun();
    const attached = attachProvenanceRunToMatvaretabellenImport(matvaretabellenImport, run.id);
    return { run, attached };
  }

  it("skriver ProvenanceRun før de øvrige entitetene og kobler provenanceRunId", async () => {
    const repos = await makeRepos();
    const { run, attached } = buildAttached();
    const result = await persistMatvaretabellenImport(attached, repos, { provenanceRun: run });

    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    expect(result.provenanceRunId).toBe(run.id);
    expect(result.phases.map((p) => p.entity)).toEqual([
      "provenanceRun",
      "evidence",
      "attributeProvenance",
      "ingredient",
    ]);

    expect(await repos.provenanceRuns.findById(run.id)).not.toBeNull();
    for (const ingredient of await repos.ingredients.list()) {
      expect(ingredient.provenanceRunId).toBe(run.id);
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.isExampleData).toBe(false);
    }
    for (const evidence of await repos.evidence.list())
      expect(evidence.provenanceRunId).toBe(run.id);
    for (const attr of await repos.attributeProvenance.list())
      expect(attr.provenanceRunId).toBe(run.id);
  });

  it("uten ProvenanceRun: skriver fortsatt, men med caveat og uten run-fase", async () => {
    const repos = await makeRepos();
    const result = await persistMatvaretabellenImport(matvaretabellenImport, repos);
    expect(result.wrote).toBe(true);
    expect(result.provenanceRunId).toBeUndefined();
    expect(result.caveats.some((c) => c.includes("Ingen ProvenanceRun"))).toBe(true);
    expect(result.phases.map((p) => p.entity)).not.toContain("provenanceRun");
  });

  it("dry-run skriver ingenting, også med ProvenanceRun", async () => {
    const repos = await makeRepos();
    const { run, attached } = buildAttached();
    const result = await persistMatvaretabellenImport(attached, repos, {
      provenanceRun: run,
      dryRun: true,
    });
    expect(result.wrote).toBe(false);
    expect(await repos.provenanceRuns.list()).toHaveLength(0);
    expect(await repos.ingredients.list()).toHaveLength(0);
    for (const phase of result.phases) expect(phase.skipped).toBe(phase.total);
  });

  it("ProvenanceRun uten provenanceRuns-repo gir tydelig feil og skriver ingenting", async () => {
    const repos = await makeRepos();
    const { run, attached } = buildAttached();
    const result = await persistMatvaretabellenImport(
      attached,
      {
        ingredients: repos.ingredients,
        evidence: repos.evidence,
        attributeProvenance: repos.attributeProvenance,
        sourceRecords: repos.sourceRecords,
      },
      { provenanceRun: run },
    );
    expect(result.wrote).toBe(false);
    expect(result.errors.some((e) => e.includes("provenanceRuns-repository"))).toBe(true);
    expect(await repos.ingredients.list()).toHaveLength(0);
  });

  it("entiteter som refererer en run uten at en run oppgis gir feil", async () => {
    const repos = await makeRepos();
    const { attached } = buildAttached(); // entitetene har provenanceRunId satt
    const result = await persistMatvaretabellenImport(attached, repos); // men ingen provenanceRun
    expect(result.wrote).toBe(false);
    expect(result.errors.some((e) => e.includes("provenanceRunId"))).toBe(true);
    expect(await repos.ingredients.list()).toHaveLength(0);
  });
});

describe("persistPhase med flere rader samtidig (#783)", () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({ id: String(index) }));

  /** Lagrer radene og måler hvor mange som skrives samtidig. `failOn` feiler, mens de andre bruker litt tid. */
  function recordingRepository(failOn?: string) {
    const saved = new Map<string, { id: string }>();
    const started: string[] = [];
    let active = 0;
    let peak = 0;
    const repository = {
      findById: async (id: string) => saved.get(id) ?? null,
      upsert: async (row: { id: string }) => {
        started.push(row.id);
        active += 1;
        peak = Math.max(peak, active);
        try {
          if (row.id === failOn) throw new Error(`feil på ${row.id}`);
          await new Promise((resolve) => setTimeout(resolve, 2));
          saved.set(row.id, row);
        } finally {
          active -= 1;
        }
        return row;
      },
    } as unknown as Repository<{ id: string }>;
    return { repository, saved, started, active: () => active, peak: () => peak };
  }

  it("skriver hver rad én gang, og teller nye og oppdaterte riktig", async () => {
    const recorder = recordingRepository();
    const write = () => persistPhase("rad", rows, recorder.repository, true, { concurrency: 4 });

    expect(await write()).toMatchObject({ created: 10, updated: 0 });
    expect([...recorder.started].sort()).toEqual(rows.map((row) => row.id));
    expect(recorder.peak()).toBe(4);
    expect(await write()).toMatchObject({ created: 0, updated: 10 });
  });

  it("skriver én og én i rekkefølge når ikke annet er bedt om", async () => {
    const recorder = recordingRepository();
    await persistPhase("rad", rows, recorder.repository, true);
    expect(recorder.started).toEqual(rows.map((row) => row.id));
    expect(recorder.peak()).toBe(1);
  });

  it("kaster feilen først når de påbegynte er ferdige, og begynner ikke på flere", async () => {
    const recorder = recordingRepository("1");
    await expect(
      persistPhase("rad", rows, recorder.repository, true, { concurrency: 4 }),
    ).rejects.toThrow("feil på 1");
    expect(recorder.active()).toBe(0);
    expect(recorder.started).toEqual(["0", "1", "2", "3"]);
    expect([...recorder.saved.keys()]).toEqual(["0", "2", "3"]);
  });
});

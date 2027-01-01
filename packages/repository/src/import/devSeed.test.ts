import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  SourceMetadata,
  SourceRecord,
} from "@etisk-mat/domain";
import { InMemoryRepository } from "../inMemory";
import {
  describeMatvaretabellenSeedPlan,
  evaluateDevSeedGuard,
  formatDevSeedStepSummary,
  isMatvaretabellenSourceApproved,
  runMatvaretabellenDevSeed,
  type DevSeedEnv,
} from "./devSeed";
import {
  prepareMatvaretabellenTestImport,
  type MatvaretabellenSeedRepositories,
} from "./seedMatvaretabellenTestImport";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";

// Avledet fra selve importen, så korpus-vekst (datainnhentingsagenten, ADR 0073) ikke bryter
// seed-testene ved hver nye ingrediens. Det strukturelle (9 enheter per ingrediens, 1:1
// bevis↔attributt) testes i matvaretabellen.test.ts.
const EXPECTED_INGREDIENTS = matvaretabellenImport.ingredients.length;
const EXPECTED_EVIDENCE = matvaretabellenImport.evidence.length;
const EXPECTED_ATTRIBUTE_PROVENANCE = matvaretabellenImport.attributeProvenance.length;
// Én kilde per matvare, og én for vitamin A i RE, som er hentet for seg (#846).
const EXPECTED_SNAPSHOTS = matvaretabellenTestSnapshot.rows.length + 1;

/** Et komplett, gyldig write-miljø (peker på et tydelig dev-prosjekt). */
const WRITE_ENV: DevSeedEnv = {
  ALLOW_DEV_SEED: "true",
  NODE_ENV: "development",
  SUPABASE_URL: "https://dev-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
};

function makeInMemoryRepos(): MatvaretabellenSeedRepositories {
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

/** Repo-bygger som feiler hvis den kalles (verifiserer at write-fasen IKKE nås). */
function throwingBuilder(): MatvaretabellenSeedRepositories {
  throw new Error("buildRepositories skal ikke kalles i dry-run/blocked");
}

describe("evaluateDevSeedGuard", () => {
  it("standard (uten ALLOW_DEV_SEED) → dry-run, ingen skriving", () => {
    const decision = evaluateDevSeedGuard({}, { sourceApproved: true });
    expect(decision.mode).toBe("dry-run");
    expect(decision.reasons.some((r) => r.includes("ALLOW_DEV_SEED"))).toBe(true);
  });

  it("ALLOW_DEV_SEED=true + alle krav → write", () => {
    const decision = evaluateDevSeedGuard(WRITE_ENV, { sourceApproved: true });
    expect(decision.mode).toBe("write");
  });

  it("--dry-run tvinger dry-run selv med opt-in", () => {
    const decision = evaluateDevSeedGuard(WRITE_ENV, { sourceApproved: true, dryRunFlag: true });
    expect(decision.mode).toBe("dry-run");
  });

  it("SEED_DRY_RUN=true tvinger dry-run", () => {
    const decision = evaluateDevSeedGuard(
      { ...WRITE_ENV, SEED_DRY_RUN: "true" },
      { sourceApproved: true },
    );
    expect(decision.mode).toBe("dry-run");
  });

  it("NODE_ENV=production blokkerer write", () => {
    const decision = evaluateDevSeedGuard(
      { ...WRITE_ENV, NODE_ENV: "production" },
      { sourceApproved: true },
    );
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("production"))).toBe(true);
  });

  it("manglende SUPABASE_URL blokkerer write", () => {
    const decision = evaluateDevSeedGuard(
      { ALLOW_DEV_SEED: "true", NODE_ENV: "development", SUPABASE_SERVICE_ROLE_KEY: "k" },
      { sourceApproved: true },
    );
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("SUPABASE_URL"))).toBe(true);
  });

  it("manglende SUPABASE_SERVICE_ROLE_KEY blokkerer write", () => {
    const decision = evaluateDevSeedGuard(
      { ALLOW_DEV_SEED: "true", NODE_ENV: "development", SUPABASE_URL: "https://dev.supabase.co" },
      { sourceApproved: true },
    );
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("SUPABASE_SERVICE_ROLE_KEY"))).toBe(true);
  });

  it("ikke-godkjent kilde blokkerer write", () => {
    const decision = evaluateDevSeedGuard(WRITE_ENV, { sourceApproved: false });
    expect(decision.mode).toBe("blocked");
    expect(decision.reasons.some((r) => r.includes("approved/full/nutrition"))).toBe(true);
  });

  it("advarer når URL ikke åpenbart er dev/test (men blokkerer ikke)", () => {
    const decision = evaluateDevSeedGuard(
      { ...WRITE_ENV, SUPABASE_URL: "https://abcdefgh.supabase.co" },
      { sourceApproved: true },
    );
    expect(decision.mode).toBe("write");
    expect(decision.warnings.length).toBeGreaterThan(0);
    expect(decision.targetHost).toBe("abcdefgh.supabase.co");
  });
});

describe("describeMatvaretabellenSeedPlan / isMatvaretabellenSourceApproved", () => {
  it("planen teller de kuraterte testingrediensene + bevis/attributter/snapshots", () => {
    const prepared = prepareMatvaretabellenTestImport();
    const plan = describeMatvaretabellenSeedPlan(prepared);
    expect(plan).toEqual({
      sourceRecord: 1,
      sourceSnapshots: EXPECTED_SNAPSHOTS,
      provenanceRun: 1,
      ingredients: EXPECTED_INGREDIENTS,
      evidence: EXPECTED_EVIDENCE,
      attributeProvenance: EXPECTED_ATTRIBUTE_PROVENANCE,
    });
  });

  it("kilden som seedes er approved/full/nutrition", () => {
    const prepared = prepareMatvaretabellenTestImport();
    expect(isMatvaretabellenSourceApproved(prepared.sourceRecord)).toBe(true);
    const candidate = SourceRecord.parse({ ...prepared.sourceRecord, approvalStatus: "candidate" });
    expect(isMatvaretabellenSourceApproved(candidate)).toBe(false);
  });
});

describe("runMatvaretabellenDevSeed", () => {
  it("dry-run som standard: skriver ingenting, bygger ingen repos", async () => {
    const result = await runMatvaretabellenDevSeed({
      env: {},
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
    });
    expect(result.mode).toBe("dry-run");
    expect(result.wrote).toBe(false);
    expect(result.plan.ingredients).toBe(EXPECTED_INGREDIENTS);
  });

  it("blokkerer i production uten å bygge repos", async () => {
    const result = await runMatvaretabellenDevSeed({
      env: { ...WRITE_ENV, NODE_ENV: "production" },
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
    });
    expect(result.mode).toBe("blocked");
    expect(result.wrote).toBe(false);
  });

  it("write-modus skriver hele importen via injiserte (in-memory) repos – ingen published", async () => {
    const repos = makeInMemoryRepos();
    const result = await runMatvaretabellenDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });

    expect(result.mode).toBe("write");
    expect(result.wrote).toBe(true);
    expect(result.persist?.errors).toEqual([]);

    expect(await repos.provenanceRuns.list()).toHaveLength(1);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_INGREDIENTS);
    expect(await repos.evidence.list()).toHaveLength(EXPECTED_EVIDENCE);
    expect(await repos.attributeProvenance.list()).toHaveLength(EXPECTED_ATTRIBUTE_PROVENANCE);

    for (const ingredient of await repos.ingredients.list()) {
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.status).not.toBe("published");
      expect(ingredient.isExampleData).toBe(false);
    }
  });

  it("gir den guardede env-en videre til repo-byggeren (ikke process.env)", async () => {
    const repos = makeInMemoryRepos();
    let receivedEnv: DevSeedEnv | undefined;
    await runMatvaretabellenDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: (env) => {
        receivedEnv = env;
        return repos;
      },
    });
    // Samme target som guarden validerte – ikke det process.env tilfeldigvis peker på.
    expect(receivedEnv).toBe(WRITE_ENV);
  });

  it("write-modus er idempotent (ny kjøring oppdaterer, dupliserer ikke)", async () => {
    const repos = makeInMemoryRepos();
    await runMatvaretabellenDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });
    const second = await runMatvaretabellenDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });
    expect(second.wrote).toBe(true);
    for (const phase of second.persist?.phases ?? []) {
      expect(phase.created).toBe(0);
      expect(phase.updated).toBe(phase.total);
    }
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_INGREDIENTS);
    expect(await repos.evidence.list()).toHaveLength(EXPECTED_EVIDENCE);
  });
});

describe("formatDevSeedStepSummary", () => {
  it("dry-run: viser modus, plan-tellinger og ingrediens-omfang, men ingen fase-tabell", async () => {
    const result = await runMatvaretabellenDevSeed({
      env: {},
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
    });
    const summary = formatDevSeedStepSummary(result);
    expect(summary).toContain("## Matvaretabellen dev-seed");
    expect(summary).toContain("`dry-run`");
    expect(summary).toContain("5 testingredienser");
    expect(summary).toContain(`| Ingredient | ${EXPECTED_INGREDIENTS} |`);
    expect(summary).toContain(`| EvidenceItem | ${EXPECTED_EVIDENCE} |`);
    expect(summary).not.toContain("Resultat per fase");
  });

  it("write: inkluderer per-fase created/updated/skipped-tabell", async () => {
    const repos = makeInMemoryRepos();
    const result = await runMatvaretabellenDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });
    const summary = formatDevSeedStepSummary(result);
    expect(summary).toContain("`write`");
    expect(summary).toContain("### Resultat per fase");
    expect(summary).toContain("| ingredient |");
    expect(summary).toContain("| provenanceRun |");
  });
});

import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { CURRENT_RECIPE_FORMULA_VERSIONS } from "./reassess";
import { handleReassess } from "./reassessCli";
import { loadCandidate } from "./fileStores";

const TS = "2026-06-13T00:00:00.000Z";

let baseDir: string;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "reassess-"));
});

async function writeJson(rel: string, value: unknown): Promise<void> {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function publishedCandidate(id: string): unknown {
  return {
    id,
    status: "published",
    sourceRecordId: "src-test",
    sourceUrl: "https://www.example.com/x",
    fingerprint: `url:example.com/${id}`,
    recipeId: `recipe-${id}`,
    provenanceRunIds: ["a", "b", "c", "d", "e", "f", "g"],
    discoveredAt: TS,
    statusChangedAt: TS,
  };
}

function scoresFile(candidateId: string, formulaVersion: string): unknown {
  return {
    candidateId,
    scores: [
      {
        subjectType: "recipe",
        subjectId: `recipe-${candidateId}`,
        dimension: "health",
        value: 63,
        confidence: 0.4,
        formulaVersion,
        computedAt: TS,
        explanation: { summary: "Test", factors: [], evidenceIds: [], caveats: [] },
        isExampleData: false,
      },
    ],
  };
}

describe("handleReassess", () => {
  it("re-innta publisert oppskrift med utdatert skår (published → evidence_gathered)", async () => {
    await writeJson("candidates/c1.json", publishedCandidate("c1"));
    await writeJson("scores/c1.json", scoresFile("c1", "health-recipe@0.9.0"));

    const result = await handleReassess(baseDir, { now: () => new Date(TS) });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Re-inntatt");
    expect((await loadCandidate(baseDir, "c1")).status).toBe("evidence_gathered");
  });

  it("sletter gamle KI-svar (explain/equip/review) ved re-inntak (Codex P1)", async () => {
    await writeJson("candidates/c1.json", publishedCandidate("c1"));
    await writeJson("scores/c1.json", scoresFile("c1", "health-recipe@0.9.0"));
    // Gamle svar fra forrige publisering ligger igjen i arbeidsmappa.
    await writeJson("work/c1/explain.response.json", {
      subjectType: "recipe",
      shortText: "x",
      technicalText: "y",
    });
    await writeJson("work/c1/equip.response.json", {
      steps: [],
      confidence: 0.5,
      status: "needs_review",
    });
    await writeJson("work/c1/review.response.json", { status: "pass" });

    await handleReassess(baseDir, { now: () => new Date(TS) });

    // De nedstrøms svarene er slettet, så re-kjøringen tvinger friske svar mot nye skårer.
    expect(existsSync(path.join(baseDir, "work", "c1", "explain.response.json"))).toBe(false);
    expect(existsSync(path.join(baseDir, "work", "c1", "equip.response.json"))).toBe(false);
    expect(existsSync(path.join(baseDir, "work", "c1", "review.response.json"))).toBe(false);
  });

  it("--dry-run endrer ingen status og rører ingen filer", async () => {
    await writeJson("work/c1/explain.response.json", {
      subjectType: "recipe",
      shortText: "x",
      technicalText: "y",
    });
    await writeJson("candidates/c1.json", publishedCandidate("c1"));
    await writeJson("scores/c1.json", scoresFile("c1", "health-recipe@0.9.0"));

    const result = await handleReassess(baseDir, { dryRun: true });
    expect(result.message).toContain("TØRRKJØRING");
    expect((await loadCandidate(baseDir, "c1")).status).toBe("published");
    // Tørrkjøring rører ingen svar-filer.
    expect(existsSync(path.join(baseDir, "work", "c1", "explain.response.json"))).toBe(true);
  });

  it("rører ikke publiserte oppskrifter på gjeldende formelversjon", async () => {
    await writeJson("candidates/c2.json", publishedCandidate("c2"));
    await writeJson("scores/c2.json", scoresFile("c2", CURRENT_RECIPE_FORMULA_VERSIONS.health!));

    const result = await handleReassess(baseDir, { now: () => new Date(TS) });
    expect(result.message).toContain("Ingen publiserte oppskrifter trenger re-vurdering");
    expect((await loadCandidate(baseDir, "c2")).status).toBe("published");
  });
});

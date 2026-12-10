import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RecipeReviewDecision } from "@etisk-mat/domain";
import {
  buildRecipeReviewDecision,
  isCandidateAwaitingReview,
  loadCandidateSourceIngredientLines,
  loadRecipeReviewDetail,
  splitRecipeReviewQueue,
} from "./recipe-review";
import type { PipelineCandidateView } from "./pipeline-admin";

const TS = "2026-06-15T00:00:00.000Z";

function candidate(id: string, status = "needs_review"): PipelineCandidateView {
  return { id, status, sourceUrl: `https://example.test/${id}` };
}

describe("splitRecipeReviewQueue", () => {
  it("deler i venter/vurdert basert på beslutninger", () => {
    const candidates = [candidate("c1"), candidate("c2")];
    const decisions = [
      RecipeReviewDecision.parse({
        id: "rev-1",
        candidateId: "c1",
        decision: "approved",
        createdAt: TS,
        updatedAt: TS,
      }),
    ];
    const { pending, decided } = splitRecipeReviewQueue(candidates, decisions);
    expect(pending.map((p) => p.candidate.id)).toEqual(["c2"]);
    expect(decided.map((d) => d.candidate.id)).toEqual(["c1"]);
    expect(decided[0]?.decision?.decision).toBe("approved");
  });
});

describe("buildRecipeReviewDecision", () => {
  it("bygger og validerer en beslutning, og dropper tomt notat", () => {
    const built = buildRecipeReviewDecision(
      { candidateId: "c1", decision: "rejected", notes: "  " },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", now: TS },
    );
    expect(built.decision).toBe("rejected");
    expect(built.notes).toBeUndefined();
  });

  it("beholder et reelt notat", () => {
    const built = buildRecipeReviewDecision(
      { candidateId: "c1", decision: "approved", notes: "Ser bra ut." },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", now: TS },
    );
    expect(built.notes).toBe("Ser bra ut.");
  });
});

describe("loadRecipeReviewDetail", () => {
  async function makeQueue(): Promise<string> {
    const baseDir = await mkdtemp(path.join(tmpdir(), "recipe-review-"));
    for (const sub of [
      "inbox",
      "candidates",
      "evidence",
      "ingredients",
      "recipes",
      "reviews",
      "scores",
      "explanations",
    ]) {
      await mkdir(path.join(baseDir, sub), { recursive: true });
    }
    const candidateId = "11111111-1111-4111-8111-111111111111";
    await writeFile(
      path.join(baseDir, "candidates", `${candidateId}.json`),
      JSON.stringify({
        id: candidateId,
        status: "needs_review",
        sourceRecordId: "src-x",
        sourceUrl: "https://example.test/lasagne",
        fingerprint: "url:example.test/lasagne",
        recipeId: "recipe-x",
        sourceTitle: "Lasagne",
        provenanceRunIds: [],
        discoveredAt: TS,
        statusChangedAt: TS,
      }),
      "utf8",
    );
    await writeFile(
      path.join(baseDir, "recipes", "recipe-x.json"),
      JSON.stringify({
        recipe: {
          id: "recipe-x",
          title: "Lasagne",
          slug: "lasagne",
          servings: 4,
          ingredients: [{ ingredientId: "ing-x", unspecifiedQuantity: true }],
          equipment: [],
          steps: ["Forvarm ovnen."],
          source: {
            id: "srcmeta-x",
            sourceRecordId: "src-x",
            sourceType: "manual_entry",
            title: "Lasagne",
            url: "https://example.test/lasagne",
            publisher: "Etisk Mat",
            retrievedAt: TS,
            retrievalMethod: "manual",
            reliabilityTier: "high",
            license: "Eget innhold.",
          },
          scores: [],
          tags: [],
          status: "draft",
          isExampleData: false,
          createdAt: TS,
          updatedAt: TS,
        },
        sourceIngredientLines: ["1 pakke vegansk kjøttdeig", "1 løk"],
        candidateId,
      }),
      "utf8",
    );
    await writeFile(
      path.join(baseDir, "reviews", `${candidateId}.json`),
      JSON.stringify({
        candidateId,
        skepticReview: {
          status: "pass_with_warnings",
          criticalFindings: [],
          noncriticalFindings: [{ category: "skjult_usikkerhet", detail: "Lav dekning." }],
          requiredActions: ["Skaff mer bevis."],
          publishBlockers: [],
        },
        decision: {
          status: "hold",
          blockers: ["Confidence 0.2 er under terskelen 0.4."],
          notes: [],
        },
      }),
      "utf8",
    );
    await writeFile(
      path.join(baseDir, "scores", `${candidateId}.json`),
      JSON.stringify({
        candidateId,
        scores: [
          {
            subjectType: "recipe",
            subjectId: "recipe-x",
            dimension: "health",
            basis: "per_100g",
            value: 63.4,
            confidence: 0.22,
            formulaVersion: "health-recipe@1.0.0",
            dataVersion: "health-recipe-profile@1.0.0",
            computedAt: TS,
            explanation: { summary: "Helse.", factors: [], evidenceIds: [], caveats: [] },
          },
        ],
      }),
      "utf8",
    );
    await writeFile(
      path.join(baseDir, "explanations", `${candidateId}.json`),
      JSON.stringify({
        candidateId,
        explanation: {
          subjectType: "recipe",
          shortText: "Grovt anslag.",
          technicalText: "Teknisk.",
          caveats: ["Grovt estimat."],
        },
      }),
      "utf8",
    );
    return baseDir;
  }

  it("samler oppskrift, blockers, skårer og forklaring", async () => {
    const baseDir = await makeQueue();
    const candidateId = "11111111-1111-4111-8111-111111111111";
    const detail = loadRecipeReviewDetail(candidateId, baseDir);
    expect(detail).toBeDefined();
    expect(detail?.recipe?.title).toBe("Lasagne");
    expect(detail?.recipe?.ingredientLines).toEqual(["1 pakke vegansk kjøttdeig", "1 løk"]);
    expect(detail?.blockers).toEqual(["Confidence 0.2 er under terskelen 0.4."]);
    expect(detail?.requiredActions).toEqual(["Skaff mer bevis."]);
    expect(detail?.findings).toContain("Lav dekning.");
    expect(detail?.scores).toHaveLength(1);
    expect(detail?.scores[0]?.label).toBe("Helse");
    expect(detail?.explanationShort).toBe("Grovt anslag.");
  });

  it("returnerer undefined for ukjent kandidat", async () => {
    const baseDir = await makeQueue();
    expect(loadRecipeReviewDetail("ukjent-id", baseDir)).toBeUndefined();
  });
});

describe("isCandidateAwaitingReview", () => {
  async function makeCandidates(): Promise<string> {
    const baseDir = await mkdtemp(path.join(tmpdir(), "recipe-review-status-"));
    await mkdir(path.join(baseDir, "candidates"), { recursive: true });
    const write = (id: string, status: string) =>
      writeFile(
        path.join(baseDir, "candidates", `${id}.json`),
        JSON.stringify({
          id,
          status,
          sourceRecordId: "src-x",
          sourceUrl: `https://example.test/${id}`,
          fingerprint: `url:example.test/${id}`,
          provenanceRunIds: [],
          discoveredAt: TS,
          statusChangedAt: TS,
        }),
        "utf8",
      );
    await write("await-1", "needs_review");
    await write("done-1", "published");
    return baseDir;
  }

  it("true bare når kandidaten står til vurdering", async () => {
    const baseDir = await makeCandidates();
    expect(isCandidateAwaitingReview("await-1", baseDir)).toBe(true);
    expect(isCandidateAwaitingReview("done-1", baseDir)).toBe(false);
    expect(isCandidateAwaitingReview("ukjent", baseDir)).toBe(false);
  });
});

describe("kildens egne ingredienslinjer", () => {
  it("leses fra uthentingen og gir undefined for ugyldig eller manglende fil", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kildelinjer-"));
    await mkdir(path.join(dir, "work", "k1"), { recursive: true });
    await writeFile(
      path.join(dir, "work", "k1", "extract.json"),
      JSON.stringify({ ingredientLines: ["½ cup oil for frying"] }),
    );
    await mkdir(path.join(dir, "work", "k2"), { recursive: true });
    await writeFile(path.join(dir, "work", "k2", "extract.json"), JSON.stringify({ title: "x" }));
    expect(loadCandidateSourceIngredientLines("k1", dir)).toEqual(["½ cup oil for frying"]);
    expect(loadCandidateSourceIngredientLines("k2", dir)).toBeUndefined();
    expect(loadCandidateSourceIngredientLines("k3", dir)).toBeUndefined();
    expect(loadCandidateSourceIngredientLines("..", dir)).toBeUndefined();
  });
});

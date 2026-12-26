import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  EvidenceItem,
  IngredientReviewDecision,
  Recipe,
  RecipeCandidate,
  gapDimensionKey,
} from "@etisk-mat/domain";
import type { ReviewDecisionsPort } from "./applyReviewsCli";
import { createFilePipelineStores, ensurePipelineDirs, loadCandidate } from "./fileStores";
import { handleResumeHeldBack } from "./resumeHeldBackCli";
import { runGatherEvidenceStep, type PipelineStores } from "./steps";

const TS = "2026-12-26T06:30:00.000Z";
const CANDIDATE = "cand-arme-riddere";
/** Finnes i korpuset med næringstall. */
const CARROT = "ing-mvt-gulrot";
const SYRUP = "ing-testsirup";

let baseDir: string;

const writeJson = async (rel: string, value: unknown) => {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
};

const line = (ingredientId: string, grams: number) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g",
  canonicalQuantity: grams,
  canonicalUnit: "g",
});

const recipe = Recipe.parse({
  id: "recipe-arme-riddere",
  title: "Arme riddere",
  slug: "arme-riddere",
  servings: 2,
  ingredients: [line(CARROT, 200), line(SYRUP, 30)],
  steps: ["Stek."],
  source: { id: "srcm-x", sourceType: "other", title: "Testkilde", retrievedAt: TS },
  createdAt: TS,
  updatedAt: TS,
});

function decisions(...matched: string[]): ReviewDecisionsPort {
  const rows = matched.map((target) =>
    IngredientReviewDecision.parse({
      id: "11111111-1111-4111-8111-111111111111",
      ingredientId: SYRUP,
      decision: "matched_existing",
      matchedIngredientId: target,
      createdAt: TS,
      updatedAt: TS,
    }),
  );
  return { list: async () => rows, deleteByIngredient: async () => false };
}

/** Fil-storene, med næring for sirupen når den er «fylt i databasen». */
function stores(extra: { filled?: boolean; closed?: boolean } = {}): PipelineStores {
  const files = createFilePipelineStores(baseDir);
  const filled = EvidenceItem.parse({
    id: "ev-sirup",
    subjectType: "ingredient",
    subjectId: SYRUP,
    claim: "Energi: 300 kcal per 100 g",
    dimension: "health",
    value: 300,
    valueUnit: "kcal",
    valueBasis: "per_100g",
    source: { id: "srcm-mvt", sourceType: "database", title: "Matvaretabellen", retrievedAt: TS },
    confidence: 0.85,
    retrievedAt: TS,
  });
  return {
    ...files,
    ...(extra.closed ? { closedGaps: new Set([gapDimensionKey(SYRUP, "nutrition")]) } : {}),
    evidence: {
      ...files.evidence,
      nutritionFor: async (id) =>
        extra.filled && id === SYRUP ? [filled] : files.evidence.nutritionFor(id),
    },
  };
}

const status = async () => (await loadCandidate(baseDir, CANDIDATE)).status;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "resume-held-back-"));
  await ensurePipelineDirs(baseDir);
  await writeJson(`ingredients/${SYRUP}.json`, {
    id: SYRUP,
    canonicalName: "testsirup",
    slug: "testsirup",
    category: "annet",
    evidenceIds: [],
    status: "draft",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
  await writeJson(`recipes/${recipe.id}.json`, {
    recipe,
    sourceIngredientLines: [],
    candidateId: CANDIDATE,
  });
  await writeJson(`work/${CANDIDATE}/recipe.json`, recipe);
  const candidate = RecipeCandidate.parse({
    id: CANDIDATE,
    status: "canonicalized",
    sourceRecordId: "src-wikibooks-cookbook",
    sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:French_Toast",
    fingerprint: "url:en.wikibooks.org/wiki/cookbook:french_toast",
    recipeId: recipe.id,
    provenanceRunIds: [],
    discoveredAt: TS,
    statusChangedAt: TS,
  });
  // Samme vei inn som i en kjøring: bevissteget holder oppskriften tilbake.
  await runGatherEvidenceStep(candidate, recipe, stores());
});

describe("handleResumeHeldBack", () => {
  it("lar oppskriften stå når ingrediensen fortsatt mangler næring", async () => {
    expect(await status()).toBe("blocked_on_ingredients");
    const result = await handleResumeHeldBack(baseDir, {
      stores: stores(),
      decisions: decisions(),
    });
    expect(result.message).toContain("Holdes fortsatt tilbake: 1");
    expect(result.message).toContain("testsirup");
    expect(await status()).toBe("blocked_on_ingredients");
  });

  it("slipper oppskriften videre når næringen er fylt, og bevissteget godtar den", async () => {
    const filled = stores({ filled: true });
    await handleResumeHeldBack(baseDir, { stores: filled, decisions: decisions() });
    const candidate = await loadCandidate(baseDir, CANDIDATE);
    expect(candidate.status).toBe("canonicalized");
    expect(candidate.lastError).toBeUndefined();
    const next = await runGatherEvidenceStep(candidate, recipe, filled);
    expect(next.candidate.status).toBe("evidence_gathered");
  });

  it("slipper oppskriften videre når næringen er godkjent som «ikke aktuelt»", async () => {
    await handleResumeHeldBack(baseDir, {
      stores: stores({ closed: true }),
      decisions: decisions(),
    });
    expect(await status()).toBe("canonicalized");
  });

  it("tar i bruk en sammenslåing, også i arbeidskopien stegene leser", async () => {
    await handleResumeHeldBack(baseDir, { stores: stores(), decisions: decisions("ing-mvt-lok") });
    expect(await status()).toBe("canonicalized");
    const work = JSON.parse(
      await readFile(path.join(baseDir, "work", CANDIDATE, "recipe.json"), "utf8"),
    ) as Recipe;
    expect(work.ingredients.map((entry) => entry.ingredientId)).toEqual([CARROT, "ing-mvt-lok"]);
  });

  it("--dry-run endrer ingenting", async () => {
    const result = await handleResumeHeldBack(baseDir, {
      dryRun: true,
      stores: stores({ filled: true }),
      decisions: decisions(),
    });
    expect(result.message).toContain("Ville gått videre: 1");
    expect(await status()).toBe("blocked_on_ingredients");
  });
});

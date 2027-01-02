import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  findRejectedWithSameContent,
  RecipeReviewDecision,
  ReviewResolution,
} from "@etisk-mat/domain";
import {
  buildLocalRecipeReviewDecisions,
  handleApplyRecipeReviews,
  staticDecisionsPort,
  type RecipeReviewDecisionsPort,
} from "./applyRecipeReviewsCli";
import { staticResolutionsPort } from "./applyReviewIssuesCli";
import { createFilePipelineStores, listRejectedCandidates, loadCandidate } from "./fileStores";
import { returnToScoring } from "./orderedRerunsCli";
import { advanceCandidate } from "./steps";

const TS = "2026-06-15T00:00:00.000Z";

function fakePort(decisions: RecipeReviewDecision[]): RecipeReviewDecisionsPort {
  return { list: async () => decisions };
}

let baseDir: string;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "apply-recipe-reviews-"));
});

async function writeJson(rel: string, value: unknown): Promise<void> {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

const CANDIDATE_ID = "11111111-1111-4111-8111-111111111111";

const CANDIDATE = {
  id: CANDIDATE_ID,
  status: "needs_review",
  sourceRecordId: "src-etisk-mat-egne-oppskrifter",
  sourceUrl: "https://www.etiskmat.no/egne-oppskrifter/lasagne",
  fingerprint: "url:etiskmat.no/egne-oppskrifter/lasagne",
  recipeId: "recipe-lasagne",
  sourceTitle: "Lasagne",
  provenanceRunIds: [],
  discoveredAt: TS,
  statusChangedAt: TS,
};

const IMPORTED_RECIPE = {
  recipe: {
    id: "recipe-lasagne",
    title: "Lasagne",
    slug: "lasagne",
    servings: 4,
    categories: { meals: [], servingRoles: ["hovedrett"], dishTypes: [] },
    ingredients: [
      {
        ingredientId: "ing-mvt-lok",
        displayQuantity: 1,
        displayUnit: "stk",
        canonicalQuantity: 75,
        canonicalUnit: "g",
      },
    ],
    steps: ["Stek løken."],
    source: { id: "srcmeta-1", sourceType: "manual_entry", title: "Lasagne", retrievedAt: TS },
    status: "draft",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  },
  sourceIngredientLines: ["1 løk"],
  candidateId: CANDIDATE_ID,
};

const SCORES = {
  candidateId: CANDIDATE_ID,
  scores: [
    {
      subjectType: "recipe",
      subjectId: "recipe-lasagne",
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
};

/** Et åpent review-issue i fil-køen (publiserings-guarden, ADR 0161). */
const OPEN_ISSUE = {
  id: "issue-uspesifisert-mengde",
  kind: "ill_defined_quantity",
  severity: "blocker",
  subjectType: "recipe_line",
  candidateId: CANDIDATE_ID,
  linePosition: 0,
  explanation: "Mengden er uspesifisert.",
  status: "open",
  detectedAt: TS,
};

/** En lagret admin-resolusjon for issuet over – ennå ikke lagt inn av apply-review-issues. */
const STORED_RESOLUTION = ReviewResolution.parse({
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  issueId: "issue-uspesifisert-mengde",
  action: "set_quantity",
  structuredPayload: { displayQuantity: 1, displayUnit: "ts" },
  createdAt: TS,
  updatedAt: TS,
});

function reviewDecision(d: "approved" | "rejected"): RecipeReviewDecision {
  return RecipeReviewDecision.parse({
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    candidateId: CANDIDATE_ID,
    decision: d,
    createdAt: TS,
    updatedAt: TS,
  });
}

async function readRecipeFile(): Promise<{
  recipe: { status: string; scores: unknown[] };
  sourceIngredientLines: string[];
}> {
  return JSON.parse(await readFile(path.join(baseDir, "recipes", "recipe-lasagne.json"), "utf8"));
}

async function readCandidateStatus(): Promise<string> {
  const raw = JSON.parse(
    await readFile(path.join(baseDir, "candidates", `${CANDIDATE_ID}.json`), "utf8"),
  );
  return raw.status as string;
}

describe("handleApplyRecipeReviews", () => {
  it("approved: publiserer oppskriften (status + skårer) og avanserer kandidaten", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: staticResolutionsPort([]),
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Publisert: 1");

    const saved = await readRecipeFile();
    expect(saved.recipe.status).toBe("published");
    expect(saved.recipe.scores).toHaveLength(1);
    expect(saved.sourceIngredientLines).toEqual(["1 løk"]); // kilde-linjene bevart
    expect(await readCandidateStatus()).toBe("published");

    // ADR 0157: publisering godkjenner oppskriften for den offentlige live-katalogen.
    const allowlist = JSON.parse(
      await readFile(path.join(baseDir, "live-catalog-allowlist.json"), "utf8"),
    );
    expect(allowlist.recipeIds).toEqual(["recipe-lasagne"]);
  });

  it("approved uten serveringsrolle: publiserer ikke, og sier hva som må gjøres (#825)", async () => {
    const { categories: _categories, ...recipe } = IMPORTED_RECIPE.recipe;
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", { ...IMPORTED_RECIPE, recipe });
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: staticResolutionsPort([]),
    });
    expect(result.message).toContain("set-categories");
    expect((await readRecipeFile()).recipe.status).toBe("draft");
    expect(await readCandidateStatus()).toBe("needs_review");
  });

  it("approved etter en ren omregning: oppskriften blir stående utenfor katalogen (ADR 0157)", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, {
      ...CANDIDATE,
      keepsCatalogPlacement: true,
    });
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);
    await writeJson("live-catalog-allowlist.json", { recipeIds: ["recipe-annen"] });

    await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: staticResolutionsPort([]),
      now: () => new Date(TS),
    });
    expect(await readCandidateStatus()).toBe("published");
    const allowlist = JSON.parse(
      await readFile(path.join(baseDir, "live-catalog-allowlist.json"), "utf8"),
    );
    expect(allowlist.recipeIds).toEqual(["recipe-annen"]);
  });

  it("en godkjenning publiserer bare versjonen den gjaldt: en ny kjøring som holdes tilbake, trenger en ny (#794)", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);
    let clock = Date.parse(TS);
    const now = () => new Date((clock += 60_000));
    const apply = (decision: RecipeReviewDecision) =>
      handleApplyRecipeReviews(baseDir, {
        decisions: fakePort([decision]),
        resolutions: staticResolutionsPort([]),
        now,
      });
    const approval = reviewDecision("approved");
    await apply(approval);
    expect(await readCandidateStatus()).toBe("published");

    // Den ferdige oppskriften kjøres på nytt, og gaten holder den nye versjonen tilbake.
    const stores = createFilePipelineStores(baseDir, { now });
    await returnToScoring(baseDir, await loadCandidate(baseDir, CANDIDATE_ID), stores);
    for (const status of ["scored", "explained", "equipped", "reviewed", "needs_review"] as const) {
      await advanceCandidate(await loadCandidate(baseDir, CANDIDATE_ID), status, {}, stores);
    }
    await apply(approval);
    expect(await readCandidateStatus()).toBe("needs_review");

    await apply({ ...approval, updatedAt: now().toISOString() });
    expect(await readCandidateStatus()).toBe("published");
  });

  it("rejected: forkaster kandidaten og arkiverer den", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("rejected")]),
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Forkastet: 1");
    expect(await readCandidateStatus()).toBe("rejected");
    const saved = await readRecipeFile();
    expect(saved.recipe.status).toBe("draft"); // oppskriftsfila røres ikke ved forkasting

    // Den samme oppskriften fra en annen side kjennes igjen på linjene (ADR 20270102-vftf).
    const archive = await listRejectedCandidates(baseDir);
    expect(findRejectedWithSameContent(IMPORTED_RECIPE.sourceIngredientLines, archive)).toEqual(
      archive[0],
    );
  });

  it("--dry-run endrer ingenting", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);

    const result = await handleApplyRecipeReviews(baseDir, {
      dryRun: true,
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: staticResolutionsPort([]),
    });
    expect(result.message).toContain("TØRRKJØRING");
    expect((await readRecipeFile()).recipe.status).toBe("draft");
    expect(await readCandidateStatus()).toBe("needs_review");
  });

  it("idempotent: en allerede publisert kandidat hoppes over", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, { ...CANDIDATE, status: "published" });
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      now: () => new Date(TS),
    });
    expect(result.message).toContain("Publisert: 0");
    expect(result.message).toContain("Hoppet over");
  });

  it("feil ved henting av beslutninger gir en tydelig melding (ikke krasj)", async () => {
    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: {
        list: async () => {
          throw new Error("mangler nøkkel");
        },
      },
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Kunne ikke hente review-beslutninger");
  });

  it("lokal beslutning (ADR 0097): --approve publiserer uten Supabase", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);

    // Bygg beslutningen lokalt (slik CLI-en gjør ved --approve) og mat den inn via den statiske porten.
    const decisions = buildLocalRecipeReviewDecisions({
      approve: [CANDIDATE_ID],
      now: () => new Date(TS),
      createId: () => "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    });
    expect(decisions).toHaveLength(1);
    expect(decisions[0]).toMatchObject({ candidateId: CANDIDATE_ID, decision: "approved" });

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: staticDecisionsPort(decisions),
      // Speiler CLI-en: i det nøkkelfrie løpet degraderer guarden til advarsel (ADR 0161).
      onGuardCheckFailure: "warn",
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Publisert: 1");
    expect(await readCandidateStatus()).toBe("published");
  });

  it("publiserings-guard (ADR 0161): nekter publisering når lagrede beslutninger ikke er lagt inn", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [OPEN_ISSUE],
    });

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: staticResolutionsPort([STORED_RESOLUTION]),
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Publisert: 0");
    expect(result.message).toContain("apply-review-issues");
    expect((await readRecipeFile()).recipe.status).toBe("draft");
    expect(await readCandidateStatus()).toBe("needs_review");
  });

  it("publiserings-guard gjelder også --approve-overstyringen (lokal beslutning)", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [OPEN_ISSUE],
    });

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: staticDecisionsPort(
        buildLocalRecipeReviewDecisions({ approve: [CANDIDATE_ID], now: () => new Date(TS) }),
      ),
      resolutions: staticResolutionsPort([STORED_RESOLUTION]),
      now: () => new Date(TS),
    });
    expect(result.message).toContain("Publisert: 0");
    expect(result.message).toContain("apply-review-issues");
    expect(await readCandidateStatus()).toBe("needs_review");
  });

  it("publiserings-guard slipper gjennom når beslutningen er lagt inn (issuet er resolved)", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [{ ...OPEN_ISSUE, status: "resolved" }],
    });

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: staticResolutionsPort([STORED_RESOLUTION]),
      now: () => new Date(TS),
    });
    expect(result.message).toContain("Publisert: 1");
    expect(await readCandidateStatus()).toBe("published");
  });

  it("publiserings-guard: henting som feiler stopper kommandoen i standardløpet (fail closed)", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: {
        list: async () => {
          throw new Error("RLS-feil på review_resolutions");
        },
      },
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Ingenting er publisert");
    expect((await readRecipeFile()).recipe.status).toBe("draft");
    expect(await readCandidateStatus()).toBe("needs_review");
  });

  it("publiserings-guard degraderer med advarsel i det nøkkelfrie løpet (onGuardCheckFailure: warn, ADR 0097)", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-lasagne.json", IMPORTED_RECIPE);
    await writeJson(`scores/${CANDIDATE_ID}.json`, SCORES);

    const result = await handleApplyRecipeReviews(baseDir, {
      decisions: fakePort([reviewDecision("approved")]),
      resolutions: {
        list: async () => {
          throw new Error("mangler nøkkel");
        },
      },
      onGuardCheckFailure: "warn",
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Publisert: 1");
    expect(result.message).toContain("fikk ikke sjekket");
    expect(await readCandidateStatus()).toBe("published");
  });

  it("buildLocalRecipeReviewDecisions bygger gyldige approve- og reject-beslutninger", () => {
    let n = 0;
    const decisions = buildLocalRecipeReviewDecisions({
      approve: ["11111111-1111-4111-8111-111111111111"],
      reject: ["22222222-2222-4222-8222-222222222222"],
      notes: "manuell vurdering",
      now: () => new Date(TS),
      createId: () => `id-${(n += 1)}`,
    });
    expect(decisions.map((d) => d.decision)).toEqual(["approved", "rejected"]);
    // Alle validerer mot domeneskjemaet og bærer notatet.
    for (const d of decisions) {
      expect(() => RecipeReviewDecision.parse(d)).not.toThrow();
      expect(d.notes).toBe("manuell vurdering");
    }
  });
});

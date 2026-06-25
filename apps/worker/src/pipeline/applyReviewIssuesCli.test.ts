import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ReviewResolution,
  detectRecipeShapeReviewIssues,
  type RecipeIngredient,
  type ReviewResolutionAction,
} from "@etisk-mat/domain";
import { handleApplyReviewIssues, staticResolutionsPort } from "./applyReviewIssuesCli";

const TS = "2026-06-25T00:00:00.000Z";
const NOW = "2026-06-26T12:00:00.000Z";
const CANDIDATE_ID = "11111111-1111-4111-8111-111111111111";

const INGREDIENTS: RecipeIngredient[] = [
  { ingredientId: "ing-salt", unspecifiedQuantity: true, optional: false },
  { ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", optional: true },
];
const ISSUES = detectRecipeShapeReviewIssues(CANDIDATE_ID, INGREDIENTS, TS);

const CANDIDATE = {
  id: CANDIDATE_ID,
  status: "needs_review",
  sourceRecordId: "src-test",
  sourceUrl: "https://www.example.com/x",
  fingerprint: "url:example.com/x",
  recipeId: "recipe-test",
  provenanceRunIds: [],
  discoveredAt: TS,
  statusChangedAt: TS,
};

const IMPORTED_RECIPE = {
  recipe: {
    id: "recipe-test",
    title: "Testrett",
    slug: "testrett",
    servings: 2,
    ingredients: INGREDIENTS,
    steps: ["Kok alt."],
    source: { id: "srcmeta-1", sourceType: "manual_entry", title: "Testkilde", retrievedAt: TS },
    status: "draft",
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  },
  sourceIngredientLines: ["salt", "1 løk"],
  candidateId: CANDIDATE_ID,
};

let baseDir: string;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "apply-review-issues-"));
});

async function writeJson(rel: string, value: unknown): Promise<void> {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function seed(): Promise<void> {
  await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
  await writeJson("recipes/recipe-test.json", IMPORTED_RECIPE);
  await writeJson(`issues/${CANDIDATE_ID}.json`, { candidateId: CANDIDATE_ID, issues: ISSUES });
}

async function readRecipe(): Promise<{ recipe: { ingredients: RecipeIngredient[] } }> {
  return JSON.parse(await readFile(path.join(baseDir, "recipes", "recipe-test.json"), "utf8"));
}

async function readIssueStatuses(): Promise<Record<string, string>> {
  const raw = JSON.parse(await readFile(path.join(baseDir, "issues", `${CANDIDATE_ID}.json`), "utf8"));
  return Object.fromEntries(raw.issues.map((i: { id: string; status: string }) => [i.id, i.status]));
}

async function readCandidateStatus(): Promise<string> {
  const raw = JSON.parse(await readFile(path.join(baseDir, "candidates", `${CANDIDATE_ID}.json`), "utf8"));
  return raw.status;
}

function resolution(
  issueId: string,
  action: ReviewResolutionAction,
  extra: Record<string, unknown> = {},
): ReviewResolution {
  return ReviewResolution.parse({ id: `res-${issueId}`, issueId, action, createdAt: TS, updatedAt: TS, ...extra });
}

describe("handleApplyReviewIssues", () => {
  it("effektuerer set_quantity + remove, skriver oppskrift og markerer issues resolved", async () => {
    await seed();
    const [illDefined, optional] = ISSUES;
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([
        resolution(illDefined!.id, "set_quantity", { structuredPayload: { displayQuantity: 4, displayUnit: "g" } }),
        resolution(optional!.id, "remove"),
      ]),
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("2 anvendt");
    expect(result.message).toContain("0 blocker(e) gjenstår");

    const saved = await readRecipe();
    expect(saved.recipe.ingredients).toHaveLength(1);
    const salt = saved.recipe.ingredients[0]!;
    expect(salt.ingredientId).toBe("ing-salt");
    expect(salt.displayQuantity).toBe(4);
    expect(salt.canonicalQuantity).toBe(4);
    expect(salt.unspecifiedQuantity).toBeUndefined();

    const statuses = await readIssueStatuses();
    expect(statuses[illDefined!.id]).toBe("resolved");
    expect(statuses[optional!.id]).toBe("resolved");
  });

  it("dry-run rapporterer planen uten å skrive", async () => {
    await seed();
    const [illDefined] = ISSUES;
    const result = await handleApplyReviewIssues(baseDir, {
      dryRun: true,
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([
        resolution(illDefined!.id, "set_quantity", { structuredPayload: { displayQuantity: 4, displayUnit: "g" } }),
      ]),
    });

    expect(result.message).toContain("TØRRKJØRING");
    const saved = await readRecipe();
    expect(saved.recipe.ingredients).toHaveLength(2); // uendret
    const statuses = await readIssueStatuses();
    expect(statuses[illDefined!.id]).toBe("open"); // ikke markert
  });

  it("rapporterer resolusjon på ukjent issue som foreldreløs", async () => {
    await seed();
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([resolution("issue-finnes-ikke", "dismiss")]),
    });
    expect(result.message).toContain("Ukjente issues");
    expect(result.message).toContain("0 anvendt");
  });

  it("ingen resolusjoner ⇒ vennlig melding", async () => {
    await seed();
    const result = await handleApplyReviewIssues(baseDir, {
      resolutions: staticResolutionsPort([]),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Ingen review-resolusjoner");
  });

  it("requeue RE-INNTAR den korrigerte needs_review-kandidaten (needs_review → evidence_gathered)", async () => {
    await seed();
    const [illDefined] = ISSUES;
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      createId: () => "99999999-9999-4999-8999-999999999999",
      resolutions: staticResolutionsPort([resolution(illDefined!.id, "requeue")]),
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("Re-inntatt for ny kjøring (requeue)");
    // Codex P2: requeue ble før bare bedt om å «kjøre reassess» (som kun tar publiserte) – nå
    // re-inntas den korrigerte kandidaten faktisk slik at skåring → … → review kjøres på nytt.
    expect(await readCandidateStatus()).toBe("evidence_gathered");
  });

  it("requeue i dry-run re-inntar IKKE, bare rapporterer", async () => {
    await seed();
    const [illDefined] = ISSUES;
    const result = await handleApplyReviewIssues(baseDir, {
      dryRun: true,
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([resolution(illDefined!.id, "requeue")]),
    });
    expect(result.message).toContain("Ville re-inntatt (requeue)");
    expect(await readCandidateStatus()).toBe("needs_review");
  });
});

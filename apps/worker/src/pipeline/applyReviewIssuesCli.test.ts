import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Recipe,
  ReviewIssue,
  ReviewResolution,
  detectMissingServingsReviewIssues,
  detectRecipeShapeReviewIssues,
  type RecipeIngredient,
  type ReviewResolutionAction,
} from "@etisk-mat/domain";
import {
  collectingSubmissionsPort,
  handleApplyReviewIssues,
  staticResolutionsPort,
} from "./applyReviewIssuesCli";
import { loadAdminEvidence, loadAdminInstructions, saveAdminEvidence } from "./fileStores";
import { EvidenceItem } from "@etisk-mat/domain";
import { existsSync } from "node:fs";

const TS = "2026-06-25T00:00:00.000Z";
const NOW = "2026-06-26T12:00:00.000Z";
const CANDIDATE_ID = "11111111-1111-4111-8111-111111111111";

const INGREDIENTS: RecipeIngredient[] = [
  { ingredientId: "ing-salt", unspecifiedQuantity: true, optional: false },
  { ingredientId: "ing-lok", displayQuantity: 1, displayUnit: "stk", optional: true },
];
// `ill_defined_quantity` for salt genereres av detektoren; `optional_ingredient` for løk genereres
// ikke lenger (ADR 0173), men CLI-håndteringen dekkes fortsatt for eldre artefakter – konstruér den
// direkte, så settet matcher det tidligere detektor-resultatet.
const ISSUES = [
  ...detectRecipeShapeReviewIssues(CANDIDATE_ID, INGREDIENTS, TS),
  ReviewIssue.parse({
    id: `issue-${CANDIDATE_ID}-optional_ingredient-line1`,
    kind: "optional_ingredient",
    severity: "blocker",
    subjectType: "recipe_line",
    candidateId: CANDIDATE_ID,
    ingredientId: "ing-lok",
    linePosition: 1,
    explanation: "Valgfri ingrediens (testkonstruert).",
    detectedAt: TS,
  }),
];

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
  const raw = JSON.parse(
    await readFile(path.join(baseDir, "issues", `${CANDIDATE_ID}.json`), "utf8"),
  );
  return Object.fromEntries(
    raw.issues.map((i: { id: string; status: string }) => [i.id, i.status]),
  );
}

async function readCandidateStatus(): Promise<string> {
  const raw = JSON.parse(
    await readFile(path.join(baseDir, "candidates", `${CANDIDATE_ID}.json`), "utf8"),
  );
  return raw.status;
}

async function readAdminEvidence(
  ingredientId: string,
): Promise<{ evidence: Record<string, unknown>[] }> {
  return JSON.parse(
    await readFile(path.join(baseDir, "admin-evidence", `${ingredientId}.json`), "utf8"),
  );
}

function resolution(
  issueId: string,
  action: ReviewResolutionAction,
  extra: Record<string, unknown> = {},
): ReviewResolution {
  return ReviewResolution.parse({
    id: `res-${issueId}`,
    issueId,
    action,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });
}

describe("handleApplyReviewIssues", () => {
  it("effektuerer set_quantity + remove, skriver oppskrift og markerer issues resolved", async () => {
    await seed();
    const [illDefined, optional] = ISSUES;
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([
        resolution(illDefined!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 4, displayUnit: "g" },
        }),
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

  it("legger til en manglende linje i en publisert rett nøyaktig én gang (#769)", async () => {
    await seed();
    const issue = {
      id: `issue-${CANDIDATE_ID}-missing_ingredient-step1`,
      kind: "missing_ingredient",
      severity: "warning",
      subjectType: "recipe_step",
      candidateId: CANDIDATE_ID,
      stepOrder: 1,
      explanation: "Steget steker i fett som ikke står på ingredienslisten.",
      detectedAt: TS,
    };
    await writeJson(`issues/${CANDIDATE_ID}.json`, { candidateId: CANDIDATE_ID, issues: [issue] });
    const publish = () =>
      writeJson(`candidates/${CANDIDATE_ID}.json`, { ...CANDIDATE, status: "published" });
    await publish();
    const apply = () =>
      handleApplyReviewIssues(baseDir, {
        now: () => new Date(NOW),
        resolutions: staticResolutionsPort([
          resolution(issue.id, "add_ingredient", {
            structuredPayload: {
              ingredientId: "ing-olje",
              sourceText: "a little oil",
              displayQuantity: 5,
              displayUnit: "g",
            },
          }),
        ]),
      });
    expect((await apply()).message).toContain("1 anvendt");
    const { ingredients } = (await readRecipe()).recipe;
    expect(ingredients.map((item) => item.ingredientId)).toEqual([
      "ing-salt",
      "ing-lok",
      "ing-olje",
    ]);
    expect(await readCandidateStatus()).toBe("evidence_gathered");
    expect(await readIssueStatuses()).toEqual({ [issue.id]: "resolved" });

    await publish();
    await apply();
    expect((await readRecipe()).recipe.ingredients).toHaveLength(3);
    expect(await readCandidateStatus()).toBe("published");
  });

  it("dry-run rapporterer planen uten å skrive", async () => {
    await seed();
    const [illDefined] = ISSUES;
    const result = await handleApplyReviewIssues(baseDir, {
      dryRun: true,
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([
        resolution(illDefined!.id, "set_quantity", {
          structuredPayload: { displayQuantity: 4, displayUnit: "g" },
        }),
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

  it("materialiserer resolusjonenes notes som agent-beskjeder, og sletter dem når notatene forsvinner (ADR 0160)", async () => {
    await seed();
    const [illDefined] = ISSUES;
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      createId: () => "99999999-9999-4999-8999-999999999999",
      resolutions: staticResolutionsPort([
        resolution(illDefined!.id, "requeue", { notes: "Bruk 2 ss olje, ikke «litt»." }),
      ]),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("1 beskjed(er) til agentene ved neste kjøring");

    const instructions = await loadAdminInstructions(baseDir, CANDIDATE_ID);
    expect(instructions).toHaveLength(1);
    expect(instructions[0]).toMatchObject({
      issueId: illDefined!.id,
      action: "requeue",
      instruction: "Bruk 2 ss olje, ikke «litt».",
    });
    // Konteksten er issue-etiketten, så agenten vet hva beskjeden gjelder.
    expect(instructions[0]?.context).toBeTruthy();

    // Neste apply for samme kandidat uten notater ⇒ artefaktet slettes (ingen utdaterte beskjeder).
    // (Issuet ble re-inntatt over; re-seed issuene som åpne så resolusjonen fortsatt kobles.)
    await writeJson(`issues/${CANDIDATE_ID}.json`, { candidateId: CANDIDATE_ID, issues: ISSUES });
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      createId: () => "99999999-9999-4999-8999-999999999998",
      resolutions: staticResolutionsPort([resolution(illDefined!.id, "dismiss")]),
    });
    expect(await loadAdminInstructions(baseDir, CANDIDATE_ID)).toHaveLength(0);
    expect(existsSync(path.join(baseDir, "instructions", `${CANDIDATE_ID}.json`))).toBe(false);
  });

  it("dry-run skriver INGEN agent-beskjeder", async () => {
    await seed();
    const [illDefined] = ISSUES;
    await handleApplyReviewIssues(baseDir, {
      dryRun: true,
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([
        resolution(illDefined!.id, "requeue", { notes: "Bruk 2 ss olje." }),
      ]),
    });
    expect(existsSync(path.join(baseDir, "instructions", `${CANDIDATE_ID}.json`))).toBe(false);
  });

  it("enter_data skriver et kildebelagt admin-bevis (lesbart av bevis-oppslagene) og løser issuet", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-test.json", IMPORTED_RECIPE);
    const envIssue = {
      id: "issue-env-salt",
      kind: "missing_environment",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: CANDIDATE_ID,
      ingredientId: "ing-salt",
      linePosition: 0,
      explanation: "Mangler miljødata.",
      status: "open",
      detectedAt: TS,
    };
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [envIssue],
    });

    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([
        resolution("issue-env-salt", "enter_data", {
          freeText: "Salt: klimaavtrykk 0,02 kg CO2e per kg.",
          structuredPayload: {
            value: 0.02,
            valueUnit: "kg_co2e",
            valueBasis: "per_kg",
            sourceTitle: "Kilde",
          },
        }),
      ]),
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("1 bevis lagt inn");
    const adminEv = await readAdminEvidence("ing-salt");
    expect(adminEv.evidence).toHaveLength(1);
    expect(adminEv.evidence[0]!.dimension).toBe("environment");
    expect(adminEv.evidence[0]!.value).toBe(0.02);
    expect((adminEv.evidence[0]!.source as { sourceType: string }).sourceType).toBe("manual_entry");
    expect((await readIssueStatuses())["issue-env-salt"]).toBe("resolved");
  });

  it("saveAdminEvidence avviser sti-utrygt subjectId (sti-traversering)", async () => {
    const evil = EvidenceItem.parse({
      id: "ev-evil",
      subjectType: "ingredient",
      subjectId: "../../evil",
      claim: "x",
      dimension: "environment",
      value: 1,
      valueUnit: "kg_co2e",
      valueBasis: "per_kg",
      source: { id: "srcm-evil", sourceType: "manual_entry", title: "X", retrievedAt: TS },
      confidence: 0.5,
      retrievedAt: TS,
    });
    await saveAdminEvidence(baseDir, [evil]);
    // Ingen fil skrevet utenfor admin-evidence/, og lesing av et sti-utrygt id gir tom liste.
    expect(existsSync(path.join(baseDir, "..", "evil.json"))).toBe(false);
    expect(await loadAdminEvidence(baseDir, "../../evil")).toEqual([]);
  });

  it("incorporate_subrecipe legger underoppskriften i innboks-porten og løser issuet", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-test.json", IMPORTED_RECIPE);
    const compositeIssue = {
      id: "issue-composite-salt",
      kind: "composite_ingredient",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: CANDIDATE_ID,
      ingredientId: "ing-salt",
      linePosition: 0,
      explanation: "Sammensatt rett.",
      context: { ingredientName: "Pesto" },
      status: "open",
      detectedAt: TS,
    };
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [compositeIssue],
    });

    const submissions: unknown[] = [];
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      createId: () => "22222222-2222-4222-8222-222222222222",
      submissions: collectingSubmissionsPort(submissions),
      resolutions: staticResolutionsPort([
        resolution("issue-composite-salt", "incorporate_subrecipe", {
          freeText: "Pesto\n100 g basilikum\n50 g parmesan",
        }),
      ]),
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("1 underoppskrift(er) i innboks");
    expect(submissions).toHaveLength(1);
    const sub = submissions[0] as { rawText: string; note: string; status: string; id: string };
    expect(sub.rawText).toContain("basilikum");
    expect(sub.note).toContain("Pesto");
    expect(sub.status).toBe("inbox");
    expect((await readIssueStatuses())["issue-composite-salt"]).toBe("resolved");
  });

  it("borrow_data løser issuet og rapporterer advarsel når kilden mangler skårbar næring", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, CANDIDATE);
    await writeJson("recipes/recipe-test.json", IMPORTED_RECIPE);
    const nutritionIssue = {
      id: "issue-nutrition-salt",
      kind: "missing_nutrition",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: CANDIDATE_ID,
      ingredientId: "ing-salt",
      linePosition: 0,
      explanation: "Mangler næring.",
      status: "open",
      detectedAt: TS,
    };
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [nutritionIssue],
    });

    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      // «ing-ukjent» finnes ikke i Matvaretabellen-importen ⇒ ingen skårbar næring å låne.
      resolutions: staticResolutionsPort([
        resolution("issue-nutrition-salt", "borrow_data", { freeText: "ing-ukjent" }),
      ]),
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("1 næringslån");
    expect(result.message).toContain("ingen skårbar næring");
    // Issuet er likevel løst (admins beslutning er tatt; lånet ga bare ingen data fra denne kilden).
    expect((await readIssueStatuses())["issue-nutrition-salt"]).toBe("resolved");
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

  // ── Fail-closed på publiserte (ikke-re-inntakbare) kandidater (ADR 0170, Codex PR #500) ──

  /** Seeder en PUBLISERT kandidat med ett åpent velferds-hull (speiler Gresk salat / feta). */
  async function seedPublishedWithWelfareGap(): Promise<{ issueId: string }> {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, { ...CANDIDATE, status: "published" });
    await writeJson("recipes/recipe-test.json", IMPORTED_RECIPE);
    const welfareIssue = {
      id: "issue-welfare-feta",
      kind: "missing_welfare",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: CANDIDATE_ID,
      ingredientId: "ing-salt",
      linePosition: 0,
      explanation: "Mangler dyrevelferdsdata.",
      status: "open",
      detectedAt: TS,
    };
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [welfareIssue],
    });
    return { issueId: welfareIssue.id };
  }

  it("publisert kandidat: requeue holdes igjen og issuet forblir open (bug-en Codex fant i #500)", async () => {
    // Før fiksen ble issuet flippet open→resolved selv om re-inntaket (needs_review → evidence_gathered)
    // aldri skjer for en publisert kandidat: hullet forsvant fra admin-køen mens skåren sto uendret.
    const { issueId } = await seedPublishedWithWelfareGap();
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([resolution(issueId, "requeue")]),
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("holdt igjen");
    // Issuet forblir OPEN – kortet kommer fortsatt opp i admin-køen (pendingReviewIssues krever open).
    expect((await readIssueStatuses())[issueId]).toBe("open");
    // Kandidaten er urørt (ikke re-inntatt).
    expect(await readCandidateStatus()).toBe("published");
    // 0 anvendt: den requeue-drevne beslutningen ble holdt igjen, ikke effektuert.
    expect(result.message).toContain("0 anvendt");
  });

  it("publisert kandidat uten kjent antall porsjoner: anslaget settes, og retten vurderes på nytt (#674)", async () => {
    const recipe = Recipe.parse({
      ...IMPORTED_RECIPE.recipe,
      servingsNotInSource: true,
      status: "published",
    });
    await writeJson(`candidates/${CANDIDATE_ID}.json`, { ...CANDIDATE, status: "published" });
    await writeJson("recipes/recipe-test.json", { ...IMPORTED_RECIPE, recipe });
    const issues = detectMissingServingsReviewIssues(CANDIDATE_ID, recipe, TS);
    await writeJson(`issues/${CANDIDATE_ID}.json`, { candidateId: CANDIDATE_ID, issues });

    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      createId: () => "99999999-9999-4999-8999-999999999999",
      resolutions: staticResolutionsPort([
        resolution(issues[0]!.id, "set_servings", { structuredPayload: { servings: 6 } }),
      ]),
    });

    expect(result.message).toContain("1 anvendt");
    expect((await readRecipe()).recipe).toMatchObject({
      servings: 6,
      servingsNotInSource: true,
      servingsEstimateApproved: true,
    });
    expect((await readIssueStatuses())[issues[0]!.id]).toBe("resolved");
    expect(await readCandidateStatus()).toBe("evidence_gathered");
  });

  it("publisert kandidat med gjenåpnet linje: bare en ny beslutning tas i bruk (#728)", async () => {
    await seed();
    await writeJson(`candidates/${CANDIDATE_ID}.json`, { ...CANDIDATE, status: "published" });
    const reopened = { ...ISSUES[0]!, context: { reopenedAt: NOW } };
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [reopened],
    });
    const apply = (displayQuantity: number, updatedAt: string) =>
      handleApplyReviewIssues(baseDir, {
        now: () => new Date(NOW),
        createId: () => "99999999-9999-4999-8999-999999999999",
        resolutions: staticResolutionsPort([
          resolution(reopened.id, "set_quantity", {
            structuredPayload: { displayQuantity, displayUnit: "g" },
            updatedAt,
          }),
        ]),
      });

    expect((await apply(10, TS)).message).toContain("0 anvendt");
    expect((await readIssueStatuses())[reopened.id]).toBe("open");
    expect(await readCandidateStatus()).toBe("published");
    expect((await readRecipe()).recipe.ingredients[0]?.displayQuantity).toBeUndefined();

    expect((await apply(5, NOW)).message).toContain("1 anvendt");
    expect((await readRecipe()).recipe.ingredients[0]?.displayQuantity).toBe(5);
    expect(await readCandidateStatus()).toBe("evidence_gathered");
  });

  it("publisert kandidat: enter_data skriver IKKE bevis og lar issuet stå open", async () => {
    await writeJson(`candidates/${CANDIDATE_ID}.json`, { ...CANDIDATE, status: "published" });
    await writeJson("recipes/recipe-test.json", IMPORTED_RECIPE);
    const envIssue = {
      id: "issue-env-salt",
      kind: "missing_environment",
      severity: "warning",
      subjectType: "recipe_line",
      candidateId: CANDIDATE_ID,
      ingredientId: "ing-salt",
      linePosition: 0,
      explanation: "Mangler miljødata.",
      status: "open",
      detectedAt: TS,
    };
    await writeJson(`issues/${CANDIDATE_ID}.json`, {
      candidateId: CANDIDATE_ID,
      issues: [envIssue],
    });

    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([
        resolution("issue-env-salt", "enter_data", {
          freeText: "Salt: klimaavtrykk 0,02 kg CO2e per kg.",
          structuredPayload: {
            value: 0.02,
            valueUnit: "kg_co2e",
            valueBasis: "per_kg",
            sourceTitle: "Kilde",
          },
        }),
      ]),
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("holdt igjen");
    // Ingen bevisfil skrevet – beviset forutsatte en re-skåring som ikke kan skje på en publisert rett.
    expect(existsSync(path.join(baseDir, "admin-evidence", "ing-salt.json"))).toBe(false);
    expect((await readIssueStatuses())["issue-env-salt"]).toBe("open");
  });

  it("publisert kandidat: dismiss (ikke requeue-drevet) går som før", async () => {
    const { issueId } = await seedPublishedWithWelfareGap();
    const result = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(NOW),
      resolutions: staticResolutionsPort([resolution(issueId, "dismiss")]),
    });

    expect(result.ok).toBe(true);
    expect((await readIssueStatuses())[issueId]).toBe("dismissed");
    expect(await readCandidateStatus()).toBe("published");
  });
});

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  detectMissingFryingFatReviewIssues,
  detectMissingServingsReviewIssues,
  detectUnreviewedPortionsReviewIssues,
  detectUncertainCoatingReviewIssues,
  detectUncertainEdibleWeightReviewIssues,
  detectUncertainIngredientMatchReviewIssues,
  lineGrams,
  standardServingPortion,
  matchChoicePayload,
  Recipe,
  RecipeStep,
  resolutionAppliesToIssue,
  type IngredientDataBorrow,
  type RecipeReviewDecision,
  type ReviewResolution,
} from "@etisk-mat/domain";
import { matvaretabellenTestSnapshot, nutritionSnapshotData } from "@etisk-mat/matvaretabellen";
import { expandBorrowsFor, type NutritionSnapshotEntry } from "@/data/ingredient-data-borrow";

vi.mock("server-only", () => ({}));

const stored: ReviewResolution[] = [];
const audit: unknown[] = [];
const triggers: string[] = [];
vi.mock("@/lib/supabase/review-resolution", () => ({
  getReviewResolutionRepository: () => ({
    list: async () => stored,
    insertIfAbsent: async (resolution: ReviewResolution) => {
      if (stored.some((item) => item.issueId === resolution.issueId)) return false;
      stored.push(resolution);
      return true;
    },
    replaceOutdated: async (previousId: string, resolution: ReviewResolution) => {
      const at = stored.findIndex((item) => item.id === previousId);
      if (at === -1) return false;
      stored[at] = resolution;
      return true;
    },
  }),
}));
const overriddenRecipeIds: string[] = [];
const recipeDecisions: RecipeReviewDecision[] = [];
vi.mock("@/lib/supabase/recipe-review", () => ({
  getRecipeReviewRepository: () => ({ list: async () => recipeDecisions }),
}));
vi.mock("@/lib/supabase/recipe-override", () => ({
  getRecipeOverrideRepository: () => ({
    list: async () => overriddenRecipeIds.map((recipeId) => ({ recipeId })),
  }),
}));
vi.mock("@/lib/supabase/review-resolution-audit", () => ({
  recordReviewAuditEvent: async (snapshot: unknown) => {
    audit.push(snapshot);
    return true;
  },
}));
const rerunRequests: Array<{
  id: string;
  candidateId: string;
  baseline: string;
  requestedAt: string;
}> = [];
vi.mock("@/lib/supabase/recipe-rerun-requests", () => ({
  getRecipeRerunRequestStore: () => ({
    listSince: async () => [...rerunRequests].reverse(),
    claim: async (rows: Array<{ candidateId: string; baseline: string }>) => {
      const claimed: Array<{ id: string; candidateId: string }> = [];
      for (const row of rows) {
        const taken = rerunRequests.some(
          (item) => item.candidateId === row.candidateId && item.baseline === row.baseline,
        );
        if (taken) continue;
        const id = `lock-${rerunRequests.length + 1}`;
        rerunRequests.push({ id, ...row, requestedAt: new Date().toISOString() });
        claimed.push({ id, candidateId: row.candidateId });
      }
      return claimed;
    },
    release: async (ids: string[]) => {
      for (const id of ids) {
        const at = rerunRequests.findIndex((item) => item.id === id);
        if (at !== -1) rerunRequests.splice(at, 1);
      }
    },
  }),
}));
let triggerOutcome: "sent" | "failed" = "sent";
vi.mock("@/lib/supabase/recipe-submission", () => ({
  getRecipeSubmissionRepository: () => null,
}));
/** Datalån en agent har lagret i databasen (tom = bare grunnlaget i filene). */
const databaseBorrows: IngredientDataBorrow[] = [];
/** Matvaretabellen-rader en agent har lagret, som en lånt vekt. */
const databaseRows: NutritionSnapshotEntry[] = [];
vi.mock("@/lib/supabase/ingredient-data-borrow", async (importOriginal) => {
  const original = await importOriginal<{ loadActiveBorrowExpansion: () => Promise<unknown> }>();
  return {
    ...original,
    loadActiveBorrowExpansion: async () =>
      databaseBorrows.length + databaseRows.length > 0
        ? expandBorrowsFor(databaseBorrows, databaseRows)
        : original.loadActiveBorrowExpansion(),
  };
});
vi.mock("@/lib/pipeline-trigger", () => ({
  triggerPipelineRun: async (reason: string) => {
    triggers.push(reason);
    return { outcome: triggerOutcome };
  },
}));

// En fast kopi av fil-køen (gazpacho venter på vurdering, grønnsakssuppe er publisert), så testene ikke
// avhenger av hva pipelinen har gjort med de ekte filene siden.
const FIXTURE_ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "__fixtures__",
  "trinn-c",
);
vi.spyOn(process, "cwd").mockReturnValue(FIXTURE_ROOT);

const { createWebRecipeIssuePort, describeRecipe } = await import("./recipe-issue-port");

const CANDIDATE = "6f6b30f7-202c-4d3c-9cb0-4ed4840cafd3";
const issueId = (suffix: string) => `issue-${CANDIDATE}-${suffix}`;
const CHILI = issueId("ill_defined_quantity-line8");
const CHILI_QUANTITY = {
  issueId: CHILI,
  action: "set_quantity" as const,
  structuredPayload: { displayQuantity: 0.25, displayUnit: "stk" },
};

function storeResolution(id: string, issue: string, action: ReviewResolution["action"]) {
  stored.push({
    id,
    issueId: issue,
    action,
    ...(action === "edit_steps" ? { structuredPayload: { steps: ["Bland alt."] } } : {}),
    ...(action === "set_quantity"
      ? { structuredPayload: { displayQuantity: 50, displayUnit: "g" } }
      : {}),
    ...(action === "set_servings" ? { structuredPayload: { servings: 6 } } : {}),
    createdAt: "2026-12-09T00:00:00.000Z",
    updatedAt: "2026-12-09T00:00:00.000Z",
  });
}

async function fingerprint(): Promise<string> {
  const preview = await createWebRecipeIssuePort().preview(CHILI_QUANTITY);
  if (!preview.ok) throw new Error(preview.message);
  return preview.fingerprint;
}

describe("oppskriftsproblemer for agentkøen (web)", () => {
  beforeEach(() => {
    stored.length = 0;
    rerunRequests.length = 0;
    audit.length = 0;
    triggers.length = 0;
  });

  it("lister åpne problemer bare for oppskrifter som venter på vurdering, med navn", async () => {
    const issues = await createWebRecipeIssuePort().listOpenIssues();
    const chili = issues.find((issue) => issue.issueId === CHILI);
    expect(chili).toMatchObject({
      candidateId: CANDIDATE,
      kind: "ill_defined_quantity",
      subject: { linePosition: 8 },
    });
    expect(chili?.recipeTitle).toBeTruthy();
    // Publiserte oppskrifter (grønnsaksuppe) uten åpne problemer er ikke med.
    expect(issues.every((issue) => issue.candidateId === CANDIDATE)).toBe(true);
  });

  it("måler hvilke linjer som mangler vekt nå, og sier fra når oppskriften ikke finnes (#582)", async () => {
    const port = createWebRecipeIssuePort();
    // Linjene i gazpachoen har vekt eller er bevisst uten mengde.
    expect(await port.unresolvedWeightPositions!(CANDIDATE)).toEqual(new Set());
    expect(await port.unresolvedWeightPositions!("finnes-ikke")).toBeNull();
  });

  it("forhåndsviser og lagrer en mengde bare én gang, og aldri på et utdatert grunnlag", async () => {
    const port = createWebRecipeIssuePort();
    const preview = await port.preview(CHILI_QUANTITY);
    expect(preview).toMatchObject({ ok: true, preview: { applied: true } });
    const current = preview.ok ? preview.fingerprint : "";

    expect(
      await port.record({
        ...CHILI_QUANTITY,
        reviewedBy: "agent",
        notes: "x",
        fingerprint: "annet",
      }),
    ).toMatchObject({ ok: false, code: "stale_proposal" });
    expect(
      await port.record({
        ...CHILI_QUANTITY,
        reviewedBy: "agent",
        notes: "Kilden: ¼ chili.",
        fingerprint: current,
      }),
    ).toEqual({ ok: true });
    expect(stored).toHaveLength(1);
    expect(audit).toHaveLength(1);
    expect(await port.getIssue(CHILI)).toBeNull();
    expect(
      await port.record({
        ...CHILI_QUANTITY,
        reviewedBy: "agent",
        notes: "igjen",
        fingerprint: current,
      }),
    ).toMatchObject({ ok: false, code: "not_open" });
  });

  it("bare løsninger på det samme (linjen, eller en fjernet linje) gjør et forslag utdatert", async () => {
    const before = await fingerprint();
    // En løsning på en annen linje (loff, linje 0) og på stegene: ikke det samme.
    storeResolution(
      "00000000-0000-4000-8000-0000000000a1",
      issueId("optional_ingredient-line0"),
      "set_quantity",
    );
    storeResolution(
      "00000000-0000-4000-8000-0000000000a2",
      issueId("prep_cook_inconsistency-step8"),
      "dismiss",
    );
    expect(await fingerprint()).toBe(before);
    // Samme linje (chili er også valgfri): utdatert.
    storeResolution(
      "00000000-0000-4000-8000-0000000000a3",
      issueId("optional_ingredient-line8"),
      "remove",
    );
    expect(await fingerprint()).not.toBe(before);
  });

  it("en fjernet linje flytter posisjonene, så forslag på andre linjer blir utdaterte", async () => {
    const before = await fingerprint();
    storeResolution(
      "00000000-0000-4000-8000-0000000000b1",
      issueId("optional_ingredient-line0"),
      "remove",
    );
    expect(await fingerprint()).not.toBe(before);
  });

  it("to steglister på samme oppskrift venter på ny kjøring", async () => {
    storeResolution(
      "00000000-0000-4000-8000-0000000000c1",
      issueId("optional_ingredient-line0"),
      "edit_steps",
    );
    expect(
      await createWebRecipeIssuePort().preview({
        issueId: issueId("prep_cook_inconsistency-step8"),
        action: "edit_steps",
        structuredPayload: { steps: ["Hakk alt.", "Bland alt."] },
      }),
    ).toMatchObject({ ok: false, code: "awaiting_rerun" });
  });

  it("samler oppskrifter med lagrede løsninger i én kjøring", async () => {
    const port = createWebRecipeIssuePort();
    expect(await port.listAwaitingRerun()).toEqual([]);
    storeResolution(
      "00000000-0000-4000-8000-0000000000d1",
      issueId("optional_ingredient-line0"),
      "set_quantity",
    );
    storeResolution("00000000-0000-4000-8000-0000000000d2", CHILI, "remove");
    expect(await port.listAwaitingRerun()).toEqual([
      expect.objectContaining({ candidateId: CANDIDATE, resolutions: 2 }),
    ]);
    await port.requestRerun([CANDIDATE], "Runde ferdig.");
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toContain("ÉN kjøring");
  });

  it("avviser en underoppskrift som ikke kan brukes, både ved forslag og lagring (#758)", async () => {
    const port = createWebRecipeIssuePort();
    const link = {
      issueId: CHILI,
      action: "link_subrecipe" as const,
      structuredPayload: { subRecipeId: "finnes-ikke" },
    };
    const rejected = {
      ok: false,
      code: "invalid",
      message: expect.stringContaining("Fant ikke oppskriften"),
    };
    expect(await port.preview(link)).toMatchObject(rejected);
    expect(
      await port.record({
        ...link,
        reviewedBy: "agent",
        notes: "x",
        fingerprint: await fingerprint(),
      }),
    ).toMatchObject(rejected);
    expect(stored).toEqual([]);
  });

  it("avviser et ingrediensvalg som ikke finnes", async () => {
    const result = await createWebRecipeIssuePort().preview({
      issueId: issueId("optional_ingredient-line0"),
      action: "choose_match",
      structuredPayload: { matchedIngredientId: "finnes-ikke-xyz" },
    });
    expect(result).toMatchObject({ ok: false, code: "invalid" });
  });

  it("låser oppskriften mens kjøringen pågår, til filene er endret", async () => {
    const port = createWebRecipeIssuePort();
    storeResolution(
      "00000000-0000-4000-8000-0000000000e1",
      issueId("optional_ingredient-line0"),
      "set_quantity",
    );
    const proposal = { ...CHILI_QUANTITY };
    const before = await port.preview(proposal);
    expect(before).toMatchObject({ ok: true });

    expect(await port.requestRerun([CANDIDATE], "Runde ferdig.")).toEqual({ outcome: "sent" });
    expect(rerunRequests).toHaveLength(1);
    // En samtidig forespørsel for de samme filene får ikke låsen og sender ingen kjøring.
    expect(await port.requestRerun([CANDIDATE], "Samtidig.")).toEqual({
      outcome: "already_running",
      alreadyRunning: [CANDIDATE],
    });
    expect(triggers).toHaveLength(1);
    expect(await port.preview(proposal)).toMatchObject({ ok: false, code: "rerun_in_progress" });
    expect(
      await port.record({
        ...proposal,
        fingerprint: before.ok ? before.fingerprint : "",
        reviewedBy: "kontroll",
        notes: "Kontroll.",
      }),
    ).toMatchObject({ ok: false, code: "rerun_in_progress" });
    expect(await port.getIssue(CHILI)).toEqual({ rerunInProgress: true });
    expect((await port.listOpenIssues()).some((item) => item.issueId === CHILI)).toBe(false);
    expect(await port.listAwaitingRerun()).toEqual([]);
    expect(await port.listRerunsInProgress()).toEqual([
      expect.objectContaining({ candidateId: CANDIDATE }),
    ]);

    // Kjørings-PR-en er merget: filene har et annet fingeravtrykk, og låsen gjelder ikke lenger.
    rerunRequests[0]!.baseline = "0".repeat(64);
    expect(await port.listRerunsInProgress()).toEqual([]);
    expect(await port.preview(proposal)).toMatchObject({ ok: true });
  });

  it("merker en oppskrift som alt er kjørt med de samme løsningene, til det kommer en nyere", async () => {
    const port = createWebRecipeIssuePort();
    const [first, second] = [issueId("optional_ingredient-line0"), CHILI];
    storeResolution("00000000-0000-4000-8000-0000000000e2", first, "set_quantity");
    expect((await port.listAwaitingRerun())[0]).not.toHaveProperty("triedAt");
    await port.requestRerun([CANDIDATE], "Runde ferdig.");
    // Kjørings-PR-en er merget med nye filer, men problemet er åpent igjen med samme id.
    rerunRequests[0]!.baseline = "0".repeat(64);
    expect(await port.listAwaitingRerun()).toEqual([
      expect.objectContaining({ candidateId: CANDIDATE, triedAt: rerunRequests[0]!.requestedAt }),
    ]);
    storeResolution("00000000-0000-4000-8000-0000000000e3", second, "set_quantity");
    stored.at(-1)!.updatedAt = new Date(Date.now() + 60_000).toISOString();
    expect((await port.listAwaitingRerun())[0]).not.toHaveProperty("triedAt");
  });

  it("slipper låsen når kjøringen bare endret kandidatens status (forkasting)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const port = createWebRecipeIssuePort();
      expect(await port.requestRerun([CANDIDATE], "Runde ferdig.")).toEqual({ outcome: "sent" });
      expect(await port.listRerunsInProgress()).toHaveLength(1);
      // Kjørings-PR-en forkastet oppskriften: bare kandidatfila endres, ikke oppskrift eller problemer.
      const file = path.join(copy, "data", "pipeline", "candidates", `${CANDIDATE}.json`);
      const candidate = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
      writeFileSync(file, JSON.stringify({ ...candidate, status: "rejected" }));
      expect(await port.listRerunsInProgress()).toEqual([]);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("slipper låsen når kilden ble sjekket og siden var uendret (#786)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const port = createWebRecipeIssuePort();
      await port.requestRerun([], "Siden er endret.", {
        refetchIds: [CANDIDATE],
        rereadUnchanged: false,
      });
      expect(await port.listRerunsInProgress()).toHaveLength(1);
      const file = path.join(copy, "data", "pipeline", "candidates", `${CANDIDATE}.json`);
      const candidate = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
      const sourceCheckedAt = new Date().toISOString();
      writeFileSync(file, JSON.stringify({ ...candidate, sourceCheckedAt }));
      expect(await port.listRerunsInProgress()).toEqual([]);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("tar oppskrifter til vurdering og ferdige etter en koderettelse, og sier hvorfor de andre ikke går (#764)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    const file = path.join(copy, "data", "pipeline", "candidates", `${CANDIDATE}.json`);
    const candidate = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const problemWhen = async (status: string) => {
      writeFileSync(file, JSON.stringify({ ...candidate, status }));
      return (await createWebRecipeIssuePort().checkCodeFix([CANDIDATE]))[0]!.problem;
    };
    try {
      expect(await problemWhen("needs_review")).toBeNull();
      expect(await problemWhen("published")).toBeNull();
      for (const status of ["blocked_on_ingredients", "rejected", "scored"]) {
        expect(await problemWhen(status)).toContain(status);
      }
      expect((await createWebRecipeIssuePort().checkCodeFix(["ukjent"]))[0]!.problem).toBe(
        "ukjent oppskrift.",
      );
      // Leseren får redaktørens versjon, så skårene kjøringen lager for filversjonen, ville ikke stemt.
      overriddenRecipeIds.push("recipe-gazpacho");
      expect(await problemWhen("published")).toContain("redaktør");
      expect(await problemWhen("needs_review")).toBeNull();
    } finally {
      overriddenRecipeIds.length = 0;
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("sier hvorfor kilden ikke kan hentes på nytt", async () => {
    const port = createWebRecipeIssuePort();
    expect(await port.checkRefetch([CANDIDATE, "ukjent"])).toEqual([
      { candidateId: CANDIDATE, recipeTitle: expect.any(String), problem: null },
      { candidateId: "ukjent", recipeTitle: null, problem: "ukjent oppskrift." },
    ]);
    // En redaktørs ingrediensliste ville lagt seg over den nye oppskriften.
    overriddenRecipeIds.push("recipe-gazpacho");
    expect((await port.checkRefetch([CANDIDATE]))[0]!.problem).toContain("redaktør");
    overriddenRecipeIds.length = 0;
    // En godkjent oppskrift er alt synlig, og ville forsvunnet når godkjenningen ikke gjaldt lenger.
    const at = "2026-12-26T08:00:00.000Z";
    for (const decision of ["approved", "rejected"] as const) {
      recipeDecisions.push({
        id: "d1",
        candidateId: CANDIDATE,
        decision,
        createdAt: at,
        updatedAt: at,
      });
      expect((await port.checkRefetch([CANDIDATE]))[0]!.problem).toContain("ikke tatt i bruk");
      recipeDecisions.length = 0;
    }
  });

  it("tar bare porsjoner og uklare mengder for en oppskrift som alt er ferdig vurdert (#674, #728)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    const edit = (rel: string, change: (value: Record<string, unknown>) => unknown) => {
      const file = path.join(copy, "data", "pipeline", rel);
      writeFileSync(file, JSON.stringify(change(JSON.parse(readFileSync(file, "utf8")))));
    };
    try {
      edit(`candidates/${CANDIDATE}.json`, (value) => ({ ...value, status: "published" }));
      edit("recipes/recipe-gazpacho.json", (value) => ({
        ...value,
        recipe: { ...(value.recipe as object), servingsNotInSource: true },
      }));
      edit(`issues/${CANDIDATE}.json`, (value) => ({
        ...value,
        issues: [
          ...detectMissingServingsReviewIssues(
            CANDIDATE,
            { servings: 4, servingsNotInSource: true },
            "2026-12-26T08:00:00.000Z",
          ),
          ...(value.issues as unknown[]),
        ],
      }));
      const port = createWebRecipeIssuePort();
      const open = (await port.listOpenIssues()).filter((item) => item.candidateId === CANDIDATE);
      expect(new Set(open.map((item) => item.kind))).toEqual(
        new Set(["missing_servings", "ill_defined_quantity"]),
      );
      const servings = open.find((item) => item.kind === "missing_servings")!;

      const found = await port.getIssue(servings.issueId);
      expect(found).toMatchObject({
        recipe: { servingsNotInSource: true, servingsBasis: { totalGrams: expect.any(Number) } },
      });
      const preview = await port.preview({
        issueId: servings.issueId,
        action: "set_servings",
        structuredPayload: { servings: 6 },
      });
      expect(preview).toMatchObject({ ok: true, preview: { servingsChange: { after: 6 } } });
      storeResolution("00000000-0000-4000-8000-0000000000f1", servings.issueId, "set_servings");
      expect(await port.listAwaitingRerun()).toMatchObject([{ candidateId: CANDIDATE }]);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("regner vekt og energi for porsjonsanslag med det agentene har lagret i databasen (#755)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    const edit = (rel: string, change: (value: Record<string, unknown>) => unknown) => {
      const file = path.join(copy, "data", "pipeline", rel);
      writeFileSync(file, JSON.stringify(change(JSON.parse(readFileSync(file, "utf8")))));
    };
    const line = (ingredientId: string, quantity: number, unit: "g" | "ml") => ({
      ingredientId,
      displayQuantity: quantity,
      displayUnit: unit,
      canonicalQuantity: quantity,
      canonicalUnit: unit,
    });
    try {
      edit("recipes/recipe-gazpacho.json", (value) => {
        const { structuredSteps: _steps, ...recipe } = value.recipe as Record<string, unknown>;
        return {
          ...value,
          recipe: {
            ...recipe,
            servings: 2,
            servingsNotInSource: true,
            ingredients: [line("ing-mvt-hvetemel", 200, "g"), line("ing-mozzarella", 100, "ml")],
          },
        };
      });
      const [issue] = detectMissingServingsReviewIssues(
        CANDIDATE,
        { servings: 2, servingsNotInSource: true },
        "2026-12-26T08:00:00.000Z",
      );
      edit(`issues/${CANDIDATE}.json`, (value) => ({ ...value, issues: [issue] }));
      const port = createWebRecipeIssuePort();
      const basis = async () => {
        const found = await port.getIssue(issue!.id);
        return found && "recipe" in found ? found.recipe.servingsBasis : undefined;
      };

      expect(await basis()).toMatchObject({ totalGrams: 200, linesWithoutWeight: ["Mozzarella"] });

      // Fasit fra Matvaretabellen: olivenolje veier 0,9 g/ml og hvetemel har 343 kcal per 100 g.
      // 200 + 90 = 290 g, og 497 kcal i hver av de 2 porsjonene.
      databaseBorrows.push({
        ingredientId: "ing-mozzarella",
        densityFromId: "ing-mvt-olivenolje",
        nutritionFromId: "ing-mvt-hvetemel",
        rationale: "test",
      });
      expect(await basis()).toEqual({ totalGrams: 290, totalKcal: 994, linesWithoutWeight: [] });
      expect(
        await port.preview({
          issueId: issue!.id,
          action: "set_servings",
          structuredPayload: { servings: 5 },
        }),
      ).toMatchObject({
        ok: true,
        preview: { servingsChange: { after: 5, gramsPerServing: 58, kcalPerServing: 199 } },
      });
    } finally {
      databaseBorrows.length = 0;
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("lar porsjonen vurderes når de andre problemene er avgjort, med beslutningene regnet inn", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    const edit = (rel: string, change: (value: Record<string, unknown>) => unknown) => {
      const file = path.join(copy, "data", "pipeline", rel);
      writeFileSync(file, JSON.stringify(change(JSON.parse(readFileSync(file, "utf8")))));
    };
    const now = "2026-12-08T08:00:00.000Z";
    try {
      edit("recipes/recipe-gazpacho.json", (value) => {
        const { structuredSteps: _steps, ...recipe } = value.recipe as Record<string, unknown>;
        return {
          ...value,
          recipe: {
            ...recipe,
            servings: 4,
            servingsNotInSource: true,
            categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: [] },
            portions: { source: {} },
            ingredients: [
              {
                ingredientId: "ing-mvt-hvetemel",
                displayQuantity: 800,
                displayUnit: "g",
                canonicalQuantity: 800,
                canonicalUnit: "g",
              },
            ],
          },
        };
      });
      const [missing] = detectMissingServingsReviewIssues(
        CANDIDATE,
        { servings: 4, servingsNotInSource: true },
        now,
      );
      const [portions] = detectUnreviewedPortionsReviewIssues(
        CANDIDATE,
        [{ code: "not_reviewed", blocking: true, message: "Antallet er ikke vurdert." }],
        now,
      );
      edit(`issues/${CANDIDATE}.json`, (value) => ({ ...value, issues: [missing, portions] }));
      const port = createWebRecipeIssuePort();
      const open = async () =>
        (await port.listOpenIssues())
          .filter(({ candidateId }) => candidateId === CANDIDATE)
          .map(({ kind }) => kind);
      expect(await open()).toEqual(["missing_servings"]);
      expect(await port.getIssue(portions!.id)).toBeNull();

      // Anslaget er satt til 6. Fasit: hvetemel har 343 kcal per 100 g, så 800 g gir 2744 / 6 = 457 kcal og 133 g.
      storeResolution("00000000-0000-4000-8000-0000000000f2", missing!.id, "set_servings");
      expect(await open()).toEqual(["unreviewed_portions"]);
      expect(await port.getIssue(portions!.id)).toMatchObject({
        recipe: { servings: 6, portionBasis: { kcalPerServing: 457, rawGramsPerServing: 133 } },
      });

      const propose = (servings: number) =>
        port.preview({
          issueId: portions!.id,
          action: "set_portions",
          structuredPayload: {
            review: { servings, reason: "En vanlig middag.", certainty: "høy" },
            completeFor: ["middag"],
          },
        });
      // 2744 / 2 = 1372 kcal er over rammen for middag (800).
      expect(await propose(2)).toMatchObject({ ok: false, code: "invalid" });
      expect(await propose(5)).toMatchObject({
        ok: true,
        preview: { servingsChange: { before: 6, after: 5, kcalPerServing: 549 } },
      });
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("bekrefter en riktig, usikker kobling, og lar et utdatert valg erstattes (#713)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const recipeFile = path.join(copy, "data", "pipeline", "recipes", "recipe-gazpacho.json");
      const { recipe } = JSON.parse(readFileSync(recipeFile, "utf8")) as {
        recipe: { ingredients: Array<{ ingredientId: string }> };
      };
      const { ingredientId } = recipe.ingredients[0]!;
      const file = path.join(copy, "data", "pipeline", "issues", `${CANDIDATE}.json`);
      const artifact = JSON.parse(readFileSync(file, "utf8")) as { issues: unknown[] };
      const [uncertain] = detectUncertainIngredientMatchReviewIssues(
        CANDIDATE,
        [
          {
            ingredientId,
            linePosition: 0,
            matchedIngredientName: "Ingrediensen",
            mergeConfidence: 0.78,
            mergeReason: "Kilden er upresis.",
          },
        ],
        "2026-12-26T08:00:00.000Z",
      );
      writeFileSync(file, JSON.stringify({ ...artifact, issues: [uncertain, ...artifact.issues] }));

      // Et valg som ble tatt da en annen ingrediens sto på linjen, skjuler ikke problemet.
      stored.push({
        id: "00000000-0000-4000-8000-0000000000a1",
        issueId: uncertain!.id,
        action: "choose_match",
        structuredPayload: matchChoicePayload("ing-gammel", { ingredientId: "ing-gammel" }),
        createdAt: "2026-12-09T00:00:00.000Z",
        updatedAt: "2026-12-09T00:00:00.000Z",
      });
      const port = createWebRecipeIssuePort();
      const isOpen = async () =>
        (await port.listOpenIssues()).some((item) => item.issueId === uncertain!.id);
      // Bekrefter valget linjens egen ingrediens, blir linjen ikke endret (ADR 0184 pkt. 13).
      const confirmsLine = async () =>
        (await port.openLineIssues!(CANDIDATE)).find((item) => item.issueId === uncertain!.id)
          ?.confirmsLine;
      expect(await isOpen()).toBe(true);
      expect(await confirmsLine()).toBe(false);
      expect(await port.listAwaitingRerun()).toEqual([]);

      const proposal = {
        issueId: uncertain!.id,
        action: "choose_match" as const,
        structuredPayload: { matchedIngredientId: ingredientId },
      };
      const preview = await port.preview(proposal);
      if (!preview.ok) throw new Error(preview.message);
      expect(preview.preview.ingredientChanges).toEqual([]);
      expect(preview.preview.note).toContain("Bekrefter at linjen er koblet");

      const decision = {
        ...proposal,
        fingerprint: preview.fingerprint,
        notes: "Kildelinjen gjelder denne varen.",
        reviewedBy: "Kontroll",
      };
      expect(await port.record(decision)).toMatchObject({ ok: true });
      expect(stored).toHaveLength(1);
      expect(stored[0]?.structuredPayload).toMatchObject({
        matchedIngredientId: ingredientId,
        line: { ingredientId },
      });
      expect(await isOpen()).toBe(false);
      expect(await confirmsLine()).toBe(true);
      expect(await port.listAwaitingRerun()).toMatchObject([{ candidateId: CANDIDATE }]);
      // En gjeldende beslutning kan fortsatt ikke skrives over.
      expect(await port.record(decision)).toMatchObject({ ok: false });
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("leser andelen som spises på nytt fra Matvaretabellen, og binder den til linjen (#868)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const recipeFile = path.join(copy, "data", "pipeline", "recipes", "recipe-gazpacho.json");
      const file = JSON.parse(readFileSync(recipeFile, "utf8")) as { recipe: unknown };
      const recipe = Recipe.parse(file.recipe);
      const line = {
        ...recipe.ingredients[0]!,
        displayQuantity: 1350,
        displayUnit: "g",
        countedUnit: undefined,
        canonicalQuantity: 1350,
        canonicalUnit: "g",
        note: "med bein",
      };
      const changed = Recipe.parse({
        ...recipe,
        ingredients: [line, ...recipe.ingredients.slice(1)],
      });
      writeFileSync(recipeFile, JSON.stringify({ ...file, recipe: changed }));
      const [uncertain] = detectUncertainEdibleWeightReviewIssues(
        CANDIDATE,
        changed,
        new Map([[line.ingredientId, { canonicalName: "Kylling", category: "kjøtt" }]]),
        "2026-12-28T08:00:00.000Z",
      );
      const issuesFile = path.join(copy, "data", "pipeline", "issues", `${CANDIDATE}.json`);
      const artifact = JSON.parse(readFileSync(issuesFile, "utf8")) as { issues: unknown[] };
      writeFileSync(
        issuesFile,
        JSON.stringify({ ...artifact, issues: [uncertain, ...artifact.issues] }),
      );

      const port = createWebRecipeIssuePort();
      const propose = (structuredPayload: Record<string, unknown>) =>
        port.preview({ issueId: uncertain!.id, action: "set_edible_weight", structuredPayload });
      expect(await propose({ fraction: 0.74, foodId: "99.999" })).toMatchObject({ ok: false });
      // Et oppdiktet tall blir ikke med: koden henter 74 % fra raden.
      const proposal = {
        issueId: uncertain!.id,
        action: "set_edible_weight" as const,
        structuredPayload: { fraction: 0.99, foodId: "03.332" },
      };
      const preview = await port.preview(proposal);
      if (!preview.ok) throw new Error(preview.message);
      expect(JSON.stringify(preview.preview)).toContain("74 %");
      expect(
        await port.record({
          ...proposal,
          fingerprint: preview.fingerprint,
          notes: "Kilden sier «chicken parts».",
          reviewedBy: "Kontroll",
        }),
      ).toMatchObject({ ok: true });
      expect(stored[0]?.structuredPayload).toMatchObject({
        fraction: 0.74,
        foodId: "03.332",
        line: { ingredientId: line.ingredientId },
      });
      const isOpen = (await port.listOpenIssues()).some((item) => item.issueId === uncertain!.id);
      expect(isOpen).toBe(false);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("lagrer om kokevannet helles av, og binder svaret til linjen (#1121)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const recipeFile = path.join(copy, "data", "pipeline", "recipes", "recipe-gazpacho.json");
      const file = JSON.parse(readFileSync(recipeFile, "utf8")) as { recipe: unknown };
      const recipe = Recipe.parse(file.recipe);
      const changed = Recipe.parse({
        ...recipe,
        ingredients: recipe.ingredients.map((line) =>
          line.ingredientId === "ing-mvt-vann"
            ? { ...line, cookingWater: { use: "unclear" } }
            : line,
        ),
      });
      writeFileSync(recipeFile, JSON.stringify({ ...file, recipe: changed }));
      const [uncertain] = detectUncertainEdibleWeightReviewIssues(
        CANDIDATE,
        changed,
        new Map([["ing-mvt-vann", { canonicalName: "Vann", category: "annet" }]]),
        "2026-12-28T08:00:00.000Z",
      );
      const issuesFile = path.join(copy, "data", "pipeline", "issues", `${CANDIDATE}.json`);
      const artifact = JSON.parse(readFileSync(issuesFile, "utf8")) as { issues: unknown[] };
      writeFileSync(
        issuesFile,
        JSON.stringify({ ...artifact, issues: [uncertain, ...artifact.issues] }),
      );
      const port = createWebRecipeIssuePort();
      const proposal = {
        issueId: uncertain!.id,
        action: "set_edible_weight" as const,
        structuredPayload: { cookingWater: "poured_off" },
      };
      const preview = await port.preview(proposal);
      if (!preview.ok) throw new Error(preview.message);
      expect(JSON.stringify(preview.preview)).toContain("kokevannet helles av");
      expect(
        await port.record({
          ...proposal,
          fingerprint: preview.fingerprint,
          notes: "Kilden sier «drain».",
          reviewedBy: "Kontroll",
        }),
      ).toMatchObject({ ok: true });
      expect(stored[0]?.structuredPayload).toMatchObject({
        cookingWater: "poured_off",
        line: { ingredientId: "ing-mvt-vann" },
      });
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("binder rollene i en panering til ingrediensene på linjene (#869)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const recipeFile = path.join(copy, "data", "pipeline", "recipes", "recipe-gazpacho.json");
      const file = JSON.parse(readFileSync(recipeFile, "utf8")) as { recipe: unknown };
      const recipe = Recipe.parse(file.recipe);
      const [food, flour] = recipe.ingredients;
      const changed = Recipe.parse({ ...recipe, steps: ["Vend fisken i melet.", ...recipe.steps] });
      writeFileSync(recipeFile, JSON.stringify({ ...file, recipe: changed }));
      const [uncertain] = detectUncertainCoatingReviewIssues(
        CANDIDATE,
        changed,
        new Map([[flour!.ingredientId, { canonicalName: "Hvetemel" }]]),
        "2026-12-28T10:00:00.000Z",
      );
      const issuesFile = path.join(copy, "data", "pipeline", "issues", `${CANDIDATE}.json`);
      const artifact = JSON.parse(readFileSync(issuesFile, "utf8")) as { issues: unknown[] };
      writeFileSync(
        issuesFile,
        JSON.stringify({ ...artifact, issues: [uncertain, ...artifact.issues] }),
      );
      const port = createWebRecipeIssuePort();
      const propose = (assignments: unknown) => ({
        issueId: uncertain!.id,
        action: "set_coating" as const,
        structuredPayload: { assignments },
      });
      const outside = [{ position: 99, ingredientId: "ing-x", role: "coated" }];
      expect(await port.preview(propose(outside))).toMatchObject({ ok: false });
      const proposal = propose([
        { position: 0, ingredientId: "ing-oppdiktet", role: "coated" },
        { position: 1, ingredientId: flour!.ingredientId, role: "flour" },
      ]);
      const preview = await port.preview(proposal);
      if (!preview.ok) throw new Error(preview.message);
      expect(JSON.stringify(preview.preview)).toContain("mel til panering");
      expect(
        await port.record({
          ...proposal,
          fingerprint: preview.fingerprint,
          notes: "Fisken vendes i melet.",
          reviewedBy: "Kontroll",
        }),
      ).toMatchObject({ ok: true });
      expect(stored[0]?.structuredPayload).toMatchObject({
        assignments: [
          { position: 0, ingredientId: food!.ingredientId, role: "coated" },
          { position: 1, ingredientId: flour!.ingredientId, role: "flour" },
        ],
      });
      // Avgjørelsen gjelder problemet, så det kommer ikke tilbake i køen.
      expect(resolutionAppliesToIssue(stored[0]!, uncertain!)).toBe(true);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("legger til en linje kilden har, også når oppskriften er publisert (#769)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const pipelineFile = (dir: string) =>
        path.join(copy, "data", "pipeline", dir, `${CANDIDATE}.json`);
      const [missing] = detectMissingFryingFatReviewIssues(
        CANDIDATE,
        ["Loff"],
        [
          RecipeStep.parse({
            id: "step-9",
            order: 9,
            kind: "cook",
            text: "Stek brødet i litt olivenolje.",
            ingredientRefs: [{ recipeIngredientPosition: 0 }],
          }),
        ],
        "2026-12-26T00:00:00.000Z",
      );
      writeFileSync(
        pipelineFile("issues"),
        JSON.stringify({ candidateId: CANDIDATE, issues: [missing] }),
      );
      const candidate = JSON.parse(readFileSync(pipelineFile("candidates"), "utf8")) as object;
      writeFileSync(
        pipelineFile("candidates"),
        JSON.stringify({ ...candidate, status: "published" }),
      );
      const port = createWebRecipeIssuePort();
      const proposal = {
        issueId: missing!.id,
        action: "add_ingredient" as const,
        structuredPayload: {
          ingredientId: "ing-mvt-olivenolje",
          section: "Garnityr",
          sourceText: "a little olive oil",
          displayQuantity: 5,
          displayUnit: "g",
          note: "anslått mengde; til steking",
        },
      };
      const preview = await port.preview(proposal);
      if (!preview.ok) throw new Error(preview.message);
      expect(JSON.stringify(preview.preview.ingredientChanges)).toContain("5 g");
      const { fingerprint } = preview;
      expect(
        await port.record({ ...proposal, fingerprint, notes: "n", reviewedBy: "Kontroll" }),
      ).toEqual({ ok: true });
      expect(await port.listAwaitingRerun()).toMatchObject([{ candidateId: CANDIDATE }]);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("retter et registrert avvik med kildens ord fra problemet, og venter når stegene alt skrives om (#881)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const recipeFile = path.join(copy, "data", "pipeline", "recipes", "recipe-gazpacho.json");
      const { recipe } = JSON.parse(readFileSync(recipeFile, "utf8")) as { recipe: Recipe };
      const words = "use half and half of the peeled and the canned ones";
      const deviation = (linePosition: number) => ({
        id: issueId(`source_deviation-line${linePosition}`),
        kind: "source_deviation",
        severity: "blocker",
        subjectType: "recipe_line",
        candidateId: CANDIDATE,
        linePosition,
        ingredientId: recipe.ingredients[linePosition]!.ingredientId,
        explanation: "Notatet avviker fra kilden.",
        status: "open",
        detectedAt: "2026-12-28T06:00:00.000Z",
        context: { sourceText: words },
      });
      const issues = [deviation(4), deviation(5)];
      writeFileSync(
        path.join(copy, "data", "pipeline", "issues", `${CANDIDATE}.json`),
        JSON.stringify({ candidateId: CANDIDATE, issues }),
      );

      const port = createWebRecipeIssuePort();
      const proposal = (item: { id: string }) => ({
        issueId: item.id,
        action: "correct_from_source" as const,
        structuredPayload: {
          note: "halvparten hermetiske",
          steps: [...recipe.steps, "Server."],
          sourceText: "noe agenten fant på",
        },
      });
      const first = await port.preview(proposal(issues[0]!));
      const second = await port.preview(proposal(issues[1]!));
      if (!first.ok || !second.ok) throw new Error("Forhåndsvisningen feilet");
      const record = (item: { id: string }, fingerprint: string) =>
        port.record({ ...proposal(item), fingerprint, notes: "n", reviewedBy: "Kontroll" });
      expect(await record(issues[0]!, first.fingerprint)).toEqual({ ok: true });
      expect(stored[0]?.structuredPayload).toMatchObject({
        note: "halvparten hermetiske",
        sourceText: words,
        line: { ingredientId: issues[0]!.ingredientId },
      });
      // Den andre skriver også hele fremgangsmåten, så den må vente til den første er tatt i bruk.
      expect(await record(issues[1]!, second.fingerprint)).toMatchObject({ ok: false });
      expect(await port.preview(proposal(issues[1]!))).toMatchObject({ ok: false });
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("en id en annen ingrediens hadde før, kan avgjøres på nytt, og avgjørelsen bindes til linjen (#943)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const file = path.join(copy, "data", "pipeline", "issues", `${CANDIDATE}.json`);
      const artifact = JSON.parse(readFileSync(file, "utf8")) as {
        issues: Array<{ id: string; ingredientId?: string }>;
      };
      const issues = artifact.issues.map((item) =>
        item.id === CHILI ? { ...item, firstFoundAt: "2026-12-26T10:30:00.000Z" } : item,
      );
      writeFileSync(file, JSON.stringify({ ...artifact, issues }));
      // Fra før avgjørelsene sa hvilken linje de gjaldt.
      storeResolution("00000000-0000-4000-8000-0000000000b2", CHILI, "accept_unspecified");

      const port = createWebRecipeIssuePort();
      const isOpen = async () =>
        (await port.listOpenIssues()).some((item) => item.issueId === CHILI);
      expect(await isOpen()).toBe(true);
      expect(await port.listAwaitingRerun()).toEqual([]);
      expect(
        await port.record({
          ...CHILI_QUANTITY,
          fingerprint: await fingerprint(),
          notes: "Kilden: ¼ chili.",
          reviewedBy: "Kontroll",
        }),
      ).toEqual({ ok: true });
      expect(stored).toHaveLength(1);
      expect(stored[0]?.structuredPayload).toMatchObject({
        displayQuantity: 0.25,
        line: { ingredientId: issues.find((item) => item.id === CHILI)!.ingredientId },
      });
      expect(await isOpen()).toBe(false);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("en gjenåpnet linje i en publisert oppskrift må avgjøres igjen, og den gamle løsningen kjøres ikke (#728)", async () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-c-"));
    cpSync(FIXTURE_ROOT, copy, { recursive: true });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
    try {
      const candidateFile = path.join(copy, "data", "pipeline", "candidates", `${CANDIDATE}.json`);
      const candidate = JSON.parse(readFileSync(candidateFile, "utf8")) as object;
      writeFileSync(candidateFile, JSON.stringify({ ...candidate, status: "published" }));
      const file = path.join(copy, "data", "pipeline", "issues", `${CANDIDATE}.json`);
      const artifact = JSON.parse(readFileSync(file, "utf8")) as { issues: Array<{ id: string }> };
      const reopenedAt = "2026-12-26T10:30:00.000Z";
      const issues = artifact.issues.map((item) =>
        item.id === CHILI ? { ...item, status: "open", context: { reopenedAt } } : item,
      );
      writeFileSync(file, JSON.stringify({ ...artifact, issues }));
      storeResolution("00000000-0000-4000-8000-0000000000b1", CHILI, "set_quantity");

      const port = createWebRecipeIssuePort();
      const open = async () => (await port.listOpenIssues()).map((item) => item.issueId);
      expect(await open()).toContain(CHILI);
      expect(await port.listAwaitingRerun()).toEqual([]);

      const proposal = {
        issueId: CHILI,
        action: "set_quantity" as const,
        structuredPayload: { displayQuantity: 5, displayUnit: "g" },
      };
      const preview = await port.preview(proposal);
      if (!preview.ok) throw new Error(preview.message);
      expect(
        await port.record({
          ...proposal,
          fingerprint: preview.fingerprint,
          notes: "Regnet ut på nytt.",
          reviewedBy: "Kontroll",
        }),
      ).toEqual({ ok: true });
      expect(stored).toHaveLength(1);
      expect(stored[0]?.structuredPayload).toMatchObject({ displayQuantity: 5 });
      expect(await open()).not.toContain(CHILI);
      expect(await port.listAwaitingRerun()).toMatchObject([{ candidateId: CANDIDATE }]);
    } finally {
      cwd.mockReturnValue(FIXTURE_ROOT);
      rmSync(copy, { recursive: true, force: true });
    }
  });

  it("gir kokt makaroni vekten til kokt pasta, og tørr makaroni sin egen", async () => {
    const pasta = { ingredientId: "ing-pasta", name: "Pasta" };
    const row = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === "05.016")!;
    const stored = {
      id: "00000000-0000-4000-8000-000000001029",
      ingredientId: pasta.ingredientId,
      ingredientName: pasta.name,
      foodId: "05.016",
      row,
      lookupKey: "mvt:05.016",
      rationale: "Test.",
      nutritionMatch: "same_food",
      usedFor: "nutrition",
    } as const;
    databaseRows.push({
      id: stored.id,
      ingredientId: pasta.ingredientId,
      ...nutritionSnapshotData(stored),
    });
    const macaroni = async (cooked: { measuredCooked?: true }) => {
      const facts = await createWebRecipeIssuePort().portionMassFacts!({ ...pasta, ...cooked });
      const quantity = { displayQuantity: 237, displayUnit: "ml", countedUnit: null };
      return lineGrams({ ...quantity, note: "makaroni" }, facts);
    };
    try {
      // Tørr: 237 ml × 0,39 g/ml (FAO). Kokt: 237 ml × 0,59 g/ml (Matvaretabellen 05.130).
      expect(await macaroni({})).toBeCloseTo(92.43, 2);
      expect(await macaroni({ measuredCooked: true })).toBeCloseTo(139.83, 2);
    } finally {
      databaseRows.length = 0;
    }
  });

  it("oppgir hvor mye smør som går på en brødskive, fra Matvaretabellen", async () => {
    const facts = await createWebRecipeIssuePort().portionMassFacts!({
      ingredientId: "ing-mvt-smor",
      name: "smør",
    });
    expect(facts?.gramPerBreadSlice).toBe(5);
  });

  it("oppgir en lånt skivevekt med matvaren den kommer fra, men lar en egen gå foran (#922)", async () => {
    const facts = async (ingredientId: string, name: string) => {
      const row = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === "06.010")!;
      const lent = {
        id: "00000000-0000-4000-8000-000000000922",
        ingredientId,
        ingredientName: name,
        foodId: "06.010",
        row,
        lookupKey: "mvt:06.010",
        rationale: "Test.",
        nutritionMatch: "proxy",
        usedFor: "slice_weight",
      } as const;
      databaseRows.push({ id: lent.id, ingredientId, ...nutritionSnapshotData(lent) });
      try {
        return await createWebRecipeIssuePort().portionMassFacts!({ ingredientId, name });
      } finally {
        databaseRows.length = 0;
      }
    };
    // Agurk 06.010: 1 skive = 6 g. Loff har 40 g selv.
    const challah = await facts("ing-challah", "Challah");
    expect(challah?.gramPerCountedUnit).toEqual({ skive: 6 });
    expect(challah?.sliceStandIn).toMatch(/^Agurk/);
    expect(challah).not.toHaveProperty("gramPerPiece");
    const loaf = await facts("ing-mvt-loff", "Loff");
    expect(loaf?.gramPerCountedUnit?.skive).toBe(40);
    expect(loaf).not.toHaveProperty("sliceStandIn");
  });

  it("bruker stykkvekten fra en lagret rad når ingrediensen mangler en egen (#1136)", async () => {
    // Pitabrød 05.188: 1 stk = 75 g. Seks personer får 450 g.
    const pita = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === "05.188")!;
    const facts = async (
      ingredientId: string,
      name: string,
      use: { nutritionMatch: "same_food" | "proxy"; usedFor: "nutrition" | "piece_weight" },
    ) => {
      const stored = {
        id: "00000000-0000-4000-8000-000000001136",
        ingredientId,
        ingredientName: name,
        foodId: pita.raw.foodId,
        row: pita,
        lookupKey: `mvt:${pita.raw.foodId}`,
        rationale: "Test.",
        ...use,
      };
      databaseRows.push({ id: stored.id, ingredientId, ...nutritionSnapshotData(stored) });
      try {
        return await createWebRecipeIssuePort().portionMassFacts!({ ingredientId, name });
      } finally {
        databaseRows.length = 0;
      }
    };
    const sameFood = { nutritionMatch: "same_food", usedFor: "nutrition" } as const;
    const bun = await facts("ing-hamburgerbrod", "Hamburgerbrød", sameFood);
    expect(bun?.gramPerPiece).toBe(75);
    expect(bun).not.toHaveProperty("pieceStandIn");
    expect(standardServingPortion(bun, 6)).toMatchObject({ grams: 450, unitLabel: "stk" });
    // En lånt vekt merkes som lånt.
    const lent = { nutritionMatch: "proxy", usedFor: "piece_weight" } as const;
    const borrowed = await facts("ing-hamburgerbrod", "Hamburgerbrød", lent);
    expect(standardServingPortion(borrowed, 6)).toMatchObject({
      grams: 450,
      foodName: pita.raw.foodName,
      borrowed: true,
    });
    // Søtpotet veier 130 g selv.
    const potato = await facts("ing-mvt-sotpotet", "Søtpotet", lent);
    expect(potato?.gramPerPiece).toBe(130);
    expect(potato).not.toHaveProperty("pieceStandIn");
  });

  it("oppgir matvarens egen porsjon når den verken har del eller stykke (#900)", async () => {
    const { servingPortion } = (await createWebRecipeIssuePort().portionMassFacts!({
      ingredientId: "ing-mvt-bulgurgryn",
      name: "Bulgur",
    }))!;
    expect(servingPortion?.grams).toBe(75);
    const loaf = await createWebRecipeIssuePort().portionMassFacts!({
      ingredientId: "ing-mvt-loff",
      name: "Loff",
    });
    expect(loaf).not.toHaveProperty("servingPortion");
    expect(loaf?.gramPerCountedUnit?.skive).toBe(40);
  });

  it("tar med vekten linjen har i gram, men ikke et volum (ADR 0184 pkt. 14 og 16)", () => {
    const line = { ingredientId: "ing-mvt-loff", displayQuantity: 1, optional: false };
    const recipe = {
      source: { title: "Kilde" },
      ingredients: [
        { ...line, countedUnit: "brød", canonicalQuantity: 250, canonicalUnit: "g" },
        { ...line, canonicalQuantity: 15, canonicalUnit: "ml" },
      ],
    } as unknown as Parameters<typeof describeRecipe>[0];
    const names = { byLinePosition: new Map() } as Parameters<typeof describeRecipe>[1];
    const [loaf, oil] = describeRecipe(recipe, names).ingredients;
    expect(loaf?.canonicalGrams).toBe(250);
    expect(oil).not.toHaveProperty("canonicalGrams");
  });

  it("oppgir vekten av én søtpotet, som frityroljen i søtpotetfries regnes fra (#751)", async () => {
    const facts = await createWebRecipeIssuePort().portionMassFacts!({
      ingredientId: "ing-mvt-sotpotet",
      name: "Søtpotet",
    });
    expect(facts?.gramPerPiece).toBe(130);
  });

  it("slipper låsen når kjøringen ikke ble sendt", async () => {
    triggerOutcome = "failed";
    try {
      expect(await createWebRecipeIssuePort().requestRerun([CANDIDATE], "Runde ferdig.")).toEqual({
        outcome: "failed",
      });
      expect(rerunRequests).toEqual([]);
    } finally {
      triggerOutcome = "sent";
    }
  });
});

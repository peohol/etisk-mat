import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeReviewDecision } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";

vi.mock("server-only", () => ({}));

const decisions: RecipeReviewDecision[] = [];
vi.mock("@/lib/supabase/recipe-review", () => ({
  getRecipeReviewRepository: () => ({
    list: async () => decisions,
    insertIfAbsent: async (decision: RecipeReviewDecision) => {
      if (decisions.some((item) => item.candidateId === decision.candidateId)) return false;
      decisions.push(decision);
      return true;
    },
    findByCandidate: async (candidateId: string) =>
      decisions.find((item) => item.candidateId === candidateId) ?? null,
    replaceOutdated: async (previousId: string, decision: RecipeReviewDecision) => {
      const at = decisions.findIndex((item) => item.id === previousId);
      if (at === -1) return false;
      decisions[at] = decision;
      return true;
    },
  }),
}));
const storedResolutionIssueIds: string[] = [];
vi.mock("@/lib/supabase/review-resolution", () => ({
  getReviewResolutionRepository: () => ({
    list: async () => storedResolutionIssueIds.map((issueId) => ({ issueId })),
  }),
}));
vi.mock("@/lib/supabase/recipe-rerun-requests", () => ({
  getRecipeRerunRequestStore: () => null,
}));
// Hvilke tilbakeholdte oppskrifter som har fått dataene sine (egen test: recipe-readiness.test.ts).
const readyToResume = new Set<string>();
vi.mock("@/data/recipe-readiness", () => ({
  loadResumeStatus: async (ids: string[]) =>
    new Map(
      ids.map((id) => [
        id,
        readyToResume.has(id)
          ? { ready: true, missing: [] }
          : { ready: false, missing: [{ ingredientId: "ing-ris", lacks: "nutrition" }] },
      ]),
    ),
}));
vi.mock("@/lib/supabase/recipe-submission", () => ({
  getRecipeSubmissionRepository: () => null,
}));
vi.mock("@/lib/pipeline-trigger", () => ({
  triggerPipelineRun: async () => ({ outcome: "sent" }),
}));

// Fast kopi av fil-køen: stekt ris er holdt tilbake (ingen mengder), grønnsakssuppe er publisert.
const FIXTURE_ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "__fixtures__",
  "trinn-d",
);
vi.spyOn(process, "cwd").mockReturnValue(FIXTURE_ROOT);

const { createWebRecipeDecisionPort } = await import("./recipe-decision-port");
const { createWebRecipeIssuePort } = await import("./recipe-issue-port");

const STEKT_RIS = "2d634ce5-b71b-49ce-afe5-f5269a800d2f";
const SUPPE = "1246b270-9425-49e4-b7eb-ae94642bb1bb";

beforeEach(() => {
  decisions.length = 0;
  storedResolutionIssueIds.length = 0;
  readyToResume.clear();
});

/** Kjører mot en kopi av fil-køen der kandidaten er endret. */
async function withCandidate(change: Record<string, unknown>, run: () => Promise<void>) {
  const copy = mkdtempSync(path.join(os.tmpdir(), "trinn-d-"));
  cpSync(FIXTURE_ROOT, copy, { recursive: true });
  const file = path.join(copy, "data", "pipeline", "candidates", `${STEKT_RIS}.json`);
  const candidate = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  writeFileSync(file, JSON.stringify({ ...candidate, ...change }));
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(copy);
  try {
    await run();
  } finally {
    cwd.mockReturnValue(FIXTURE_ROOT);
    rmSync(copy, { recursive: true, force: true });
  }
}

describe("oppskrifter til vurdering for agentkontrollen (ADR 0187)", () => {
  it.each([
    ["kilden ble hentet på nytt (#786)", "sourceRefetchedAt"],
    ["den ferdige oppskriften ble kjørt på nytt (#794)", "reworkStartedAt"],
  ])("regner ikke med en beslutning fra før %s, og erstatter den", async (_name, field) => {
    const old = "2026-08-01T08:00:00.000Z";
    decisions.push({
      id: "gammel",
      candidateId: STEKT_RIS,
      decision: "rejected",
      createdAt: old,
      updatedAt: old,
    });
    await withCandidate({ [field]: "2026-12-26T10:00:00.000Z" }, async () => {
      const port = createWebRecipeDecisionPort();
      const found = await port.get(STEKT_RIS);
      expect(found?.detail.decision).toBeNull();
      expect(await createWebRecipeIssuePort().listAwaitingRerun()).toEqual([]);
      const input = {
        candidateId: STEKT_RIS,
        notes: "Ny vurdering.",
        reviewedBy: "kontroll",
        fingerprint: found!.fingerprint,
      };
      expect(await port.recordRejection(input)).toEqual({ ok: true });
      expect(decisions).toEqual([expect.objectContaining({ notes: "Ny vurdering." })]);
      expect(await port.recordRejection(input)).toMatchObject({ code: "already_decided" });
    });
  });

  it("lister bare oppskrifter som kan avgjøres, med mengdedekning og grunn", async () => {
    const views = await createWebRecipeDecisionPort().list();
    expect(views.map((view) => view.candidateId)).toEqual([STEKT_RIS]);
    expect(views[0]).toMatchObject({
      status: "blocked_on_ingredients",
      recipeId: "recipe-stekt-ris",
      quantities: { lines: 24, withQuantity: 0 },
      decision: null,
      rerunInProgress: false,
      unappliedResolutions: 0,
    });
    expect(views[0]!.heldBecause[0]).toContain("HOLDT TILBAKE");
  });

  it("finner publiserte oppskrifter for duplikatsjekk, men ikke tilbakeholdte", async () => {
    const port = createWebRecipeDecisionPort();
    expect(await port.publishedRecipe("recipe-gronnsaksuppe")).toMatchObject({
      recipeId: "recipe-gronnsaksuppe",
    });
    // search gir databasens UUID (uuidv5 av fil-id-en); den godtas og gir fil-id-en tilbake.
    expect(
      await port.publishedRecipe(createFixtureIdToUuidMapper()("recipe-gronnsaksuppe")),
    ).toMatchObject({ recipeId: "recipe-gronnsaksuppe" });
    expect(await port.publishedRecipe("recipe-stekt-ris")).toBeNull();
    expect(await port.get(SUPPE)).toBeNull();
  });

  it("lagrer en forkasting bare med uendret fingeravtrykk og overskriver aldri", async () => {
    const port = createWebRecipeDecisionPort();
    const found = await port.get(STEKT_RIS);
    const input = {
      candidateId: STEKT_RIS,
      notes: "[Agentkontroll: Kilden oppgir ingen mengder] Ingen mengder.",
      reviewedBy: "arbeid (kontrollert av kontroll)",
    };
    expect(await port.recordRejection({ ...input, fingerprint: "gammel" })).toMatchObject({
      ok: false,
      code: "stale_proposal",
    });
    expect(await port.recordRejection({ ...input, fingerprint: found!.fingerprint })).toEqual({
      ok: true,
    });
    expect(decisions).toHaveLength(1);
    expect(decisions[0]).toMatchObject({ decision: "rejected", reviewedBy: input.reviewedBy });
    expect(await port.recordRejection({ ...input, fingerprint: found!.fingerprint })).toMatchObject(
      {
        ok: false,
        code: "already_decided",
      },
    );
    // Forkastingen venter på en ny kjøring (apply-recipe-reviews).
    expect(await createWebRecipeIssuePort().listAwaitingRerun()).toMatchObject([
      {
        candidateId: STEKT_RIS,
        recipeTitle: "Stekt ris",
        resolutions: 0,
        decision: "rejected",
      },
    ]);
  });

  it("en tilbakeholdt oppskrift tas med i neste kjøring først når dataene er på plass", async () => {
    const port = createWebRecipeIssuePort();
    expect(await port.listAwaitingRerun()).toEqual([]);
    expect((await port.rerunOverview()).heldBack).toEqual([
      {
        candidateId: STEKT_RIS,
        recipeTitle: "Stekt ris",
        missing: [{ ingredientId: "ing-ris", name: "ing-ris", lacks: "nutrition" }],
      },
    ]);
    readyToResume.add(STEKT_RIS);
    expect((await port.rerunOverview()).heldBack).toEqual([]);
    expect(await port.listAwaitingRerun()).toMatchObject([
      {
        candidateId: STEKT_RIS,
        recipeTitle: "Stekt ris",
        resolutions: 0,
        dataComplete: true,
      },
    ]);
  });

  it("en oppskrift med lagrede, ikke innførte løsninger kan ikke avgjøres", async () => {
    storedResolutionIssueIds.push(
      "issue-2d634ce5-b71b-49ce-afe5-f5269a800d2f-ill_defined_quantity-line0",
    );
    const port = createWebRecipeDecisionPort();
    const [view] = await port.list();
    expect(view).toMatchObject({ candidateId: STEKT_RIS, unappliedResolutions: 1 });
    const found = await port.get(STEKT_RIS);
    expect(
      await port.recordRejection({
        candidateId: STEKT_RIS,
        notes: "[Agentkontroll: Kilden oppgir ingen mengder] Ingen mengder.",
        reviewedBy: "arbeid (kontrollert av kontroll)",
        fingerprint: found!.fingerprint,
      }),
    ).toMatchObject({ ok: false, code: "awaiting_rerun" });
    expect(decisions).toEqual([]);
  });
});

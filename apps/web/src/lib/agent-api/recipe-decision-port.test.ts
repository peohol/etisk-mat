import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeReviewDecision } from "@etisk-mat/domain";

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
  }),
}));
vi.mock("@/lib/supabase/review-resolution", () => ({
  getReviewResolutionRepository: () => ({ list: async () => [] }),
}));
vi.mock("@/lib/supabase/recipe-rerun-requests", () => ({
  getRecipeRerunRequestStore: () => null,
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
});

describe("oppskrifter til vurdering for agentkontrollen (ADR 0187)", () => {
  it("lister bare oppskrifter som kan avgjøres, med mengdedekning og grunn", async () => {
    const views = await createWebRecipeDecisionPort().list();
    expect(views.map((view) => view.candidateId)).toEqual([STEKT_RIS]);
    expect(views[0]).toMatchObject({
      status: "blocked_on_ingredients",
      recipeId: "recipe-stekt-ris",
      quantities: { lines: 24, withQuantity: 0 },
      decision: null,
      rerunInProgress: false,
    });
    expect(views[0]!.heldBecause[0]).toContain("HOLDT TILBAKE");
  });

  it("finner publiserte oppskrifter for duplikatsjekk, men ikke tilbakeholdte", async () => {
    const port = createWebRecipeDecisionPort();
    expect(await port.publishedRecipe("recipe-gronnsaksuppe")).toMatchObject({
      recipeId: "recipe-gronnsaksuppe",
    });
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
    expect(await createWebRecipeIssuePort().listAwaitingRerun()).toEqual([
      { candidateId: STEKT_RIS, recipeTitle: "Stekt ris", resolutions: 0, decision: "rejected" },
    ]);
  });
});

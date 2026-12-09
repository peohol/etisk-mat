import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewResolution } from "@etisk-mat/domain";

vi.mock("server-only", () => ({}));

const stored: ReviewResolution[] = [];
const audit: unknown[] = [];
vi.mock("@/lib/supabase/review-resolution", () => ({
  getReviewResolutionRepository: () => ({
    list: async () => stored,
    insertIfAbsent: async (resolution: ReviewResolution) => {
      if (stored.some((item) => item.issueId === resolution.issueId)) return false;
      stored.push(resolution);
      return true;
    },
  }),
}));
vi.mock("@/lib/supabase/review-resolution-audit", () => ({
  recordReviewAuditEvent: async (snapshot: unknown) => {
    audit.push(snapshot);
    return true;
  },
}));

const { createWebRecipeIssuePort } = await import("./recipe-issue-port");

// Gazpacho venter på vurdering i fil-køen og har en uklar chilimengde på linje 8.
const CANDIDATE = "6f6b30f7-202c-4d3c-9cb0-4ed4840cafd3";
const CHILI = `issue-${CANDIDATE}-ill_defined_quantity-line8`;

describe("oppskriftsproblemer for agentkøen (web)", () => {
  beforeEach(() => {
    stored.length = 0;
    audit.length = 0;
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
    // Publiserte oppskrifter (f.eks. grønnsakssuppe) er ikke med.
    expect(issues.some((issue) => issue.candidateId.startsWith("1246b270"))).toBe(false);
  });

  it("forhåndsviser og lagrer en mengde bare én gang, og aldri over en annen beslutning", async () => {
    const port = createWebRecipeIssuePort();
    const proposal = {
      issueId: CHILI,
      action: "set_quantity" as const,
      structuredPayload: { displayQuantity: 0.25, displayUnit: "stk" },
    };
    const preview = await port.preview(proposal);
    expect(preview).toMatchObject({ ok: true, preview: { applied: true } });
    const fingerprint = preview.ok ? preview.fingerprint : "";

    expect(
      await port.record({ ...proposal, reviewedBy: "agent", notes: "x", fingerprint: "annet" }),
    ).toMatchObject({ ok: false, code: "stale_proposal" });
    const first = await port.record({
      ...proposal,
      reviewedBy: "agent",
      notes: "Kilden: ¼ chili.",
      fingerprint,
    });
    expect(first).toEqual({ ok: true });
    expect(stored).toHaveLength(1);
    expect(audit).toHaveLength(1);
    // Nå er problemet avgjort og ikke åpent lenger.
    expect(await port.getIssue(CHILI)).toBeNull();
    expect(
      await port.record({ ...proposal, reviewedBy: "agent", notes: "igjen", fingerprint }),
    ).toMatchObject({
      ok: false,
      code: "not_open",
    });
  });

  it("en lagret løsning på samme oppskrift endrer grunnlaget, og to steglister venter på ny kjøring", async () => {
    const port = createWebRecipeIssuePort();
    const issues = await port.listOpenIssues();
    const steps = issues.filter(
      (issue) => issue.candidateId === CANDIDATE && issue.kind === "prep_cook_inconsistency",
    );
    const first = await port.preview({
      issueId: CHILI,
      action: "set_quantity",
      structuredPayload: { displayQuantity: 0.25, displayUnit: "stk" },
    });
    expect(first.ok).toBe(true);
    stored.push({
      id: "00000000-0000-4000-8000-0000000000aa",
      issueId: `issue-${CANDIDATE}-optional_ingredient-line0`,
      action: "edit_steps",
      structuredPayload: { steps: ["Bland alt."] },
      createdAt: "2026-12-09T00:00:00.000Z",
      updatedAt: "2026-12-09T00:00:00.000Z",
    });
    const second = await port.preview({
      issueId: CHILI,
      action: "set_quantity",
      structuredPayload: { displayQuantity: 0.25, displayUnit: "stk" },
    });
    expect(second.ok && first.ok && second.fingerprint !== first.fingerprint).toBe(true);
    if (steps[0]) {
      expect(
        await port.preview({
          issueId: steps[0].issueId,
          action: "edit_steps",
          structuredPayload: { steps: ["Hakk alt.", "Bland alt."] },
        }),
      ).toMatchObject({ ok: false, code: "awaiting_rerun" });
    }
  });

  it("avviser et ingrediensvalg som ikke finnes", async () => {
    const issues = await createWebRecipeIssuePort().listOpenIssues();
    const any = issues[0]!;
    const result = await createWebRecipeIssuePort().preview({
      issueId: any.issueId,
      action: "choose_match",
      structuredPayload: { matchedIngredientId: "finnes-ikke-xyz" },
    });
    expect(result).toMatchObject({ ok: false, code: "invalid" });
  });
});

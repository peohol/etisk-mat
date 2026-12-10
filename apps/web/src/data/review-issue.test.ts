import { describe, expect, it } from "vitest";
import { ReviewIssue, ReviewResolution, buildReviewAuditEntry } from "@etisk-mat/domain";
import {
  availableResolutionActions,
  buildReviewResolution,
  loadReviewIssuesForCandidate,
  openIssueCountByCandidate,
  pendingEditorIssues,
  reviewResolutionSnapshot,
} from "./review-issue";

const OPTS = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", now: "2026-06-25T00:00:00.000Z" };
const TS = "2026-06-25T00:00:00.000Z";

function issue(id: string, candidateId: string): ReviewIssue {
  return ReviewIssue.parse({
    id,
    kind: "unused_equipment",
    severity: "warning",
    subjectType: "equipment",
    candidateId,
    equipmentName: "Kjele",
    explanation: "x",
    detectedAt: TS,
  });
}

describe("buildReviewResolution", () => {
  it("bygger en dismiss-beslutning", () => {
    const resolution = buildReviewResolution({ issueId: "issue-1", action: "dismiss" }, OPTS);
    expect(resolution.action).toBe("dismiss");
    expect(resolution.id).toBe(OPTS.id);
    expect(resolution.issueId).toBe("issue-1");
  });

  it("bygger en set_quantity-beslutning med structuredPayload", () => {
    const resolution = buildReviewResolution(
      {
        issueId: "issue-1",
        action: "set_quantity",
        structuredPayload: { displayQuantity: 4, displayUnit: "g" },
        notes: "  satt til 4 g  ",
      },
      OPTS,
    );
    expect(resolution.structuredPayload).toEqual({ displayQuantity: 4, displayUnit: "g" });
    expect(resolution.notes).toBe("satt til 4 g"); // trimmet
  });

  it("kaster når set_quantity mangler structuredPayload", () => {
    expect(() =>
      buildReviewResolution({ issueId: "issue-1", action: "set_quantity" }, OPTS),
    ).toThrow();
  });

  it("kaster når enter_data mangler freeText (også når den er blank)", () => {
    expect(() =>
      buildReviewResolution({ issueId: "issue-1", action: "enter_data", freeText: "   " }, OPTS),
    ).toThrow();
  });
});

describe("loadReviewIssuesForCandidate", () => {
  it("returnerer tom liste for en ukjent kandidat (robust)", () => {
    expect(loadReviewIssuesForCandidate("kandidat-finnes-ikke-xyz")).toEqual([]);
  });
});

describe("availableResolutionActions", () => {
  it("tilbyr requeue når kandidaten kan re-inntas (needs_review)", () => {
    expect(availableResolutionActions("unused_equipment", true)).toEqual([
      "edit_steps",
      "remove",
      "dismiss",
      "requeue",
    ]);
    expect(availableResolutionActions("prep_cook_inconsistency", true)).toEqual([
      "edit_steps",
      "dismiss",
      "requeue",
    ]);
  });

  it("utelater requeue når kandidaten ikke kan re-inntas (f.eks. published)", () => {
    // edit_steps/remove er recipe-redigerende og beholdes uansett status; bare requeue filtreres bort.
    expect(availableResolutionActions("unused_equipment", false)).toEqual([
      "edit_steps",
      "remove",
      "dismiss",
    ]);
    expect(availableResolutionActions("prep_cook_inconsistency", false)).toEqual([
      "edit_steps",
      "dismiss",
    ]);
  });

  it("utelater set_quantity (krever re-skåring) når kandidaten ikke kan re-inntas (ADR 0170)", () => {
    // set_quantity endrer massen og setter alltid requeue=true; uten re-inntak fail-closer apply-laget
    // den (ADR 0170). Den filtreres derfor bort sammen med requeue – kun remove/dismiss står igjen.
    expect(availableResolutionActions("ill_defined_quantity", true)).toEqual([
      "set_quantity",
      "accept_unspecified",
      "remove",
      "dismiss",
      "requeue",
    ]);
    expect(availableResolutionActions("ill_defined_quantity", false)).toEqual(["remove", "dismiss"]);
  });

  it("utelater data-utfyllende handlinger (enter_data/borrow_data) når kandidaten ikke kan re-inntas (ADR 0170)", () => {
    // Kjernen i Codex-funnet på PR #500/501: en publisert rett med et velferds-/næringshull skal IKKE
    // få tilbudt enter_data/borrow_data, for apply-laget fail-closer dem og pendingReviewIssues ville
    // ellers skjult det åpne issuet fra køen (datahull maskert). Kun dismiss står igjen.
    expect(availableResolutionActions("missing_welfare", true)).toEqual([
      "enter_data",
      "dismiss",
      "requeue",
    ]);
    expect(availableResolutionActions("missing_welfare", false)).toEqual(["dismiss"]);
    expect(availableResolutionActions("missing_nutrition", true)).toEqual([
      "enter_data",
      "borrow_data",
      "dismiss",
      "requeue",
    ]);
    expect(availableResolutionActions("missing_nutrition", false)).toEqual(["dismiss"]);
  });

  it("tilbyr choose_match for usikker match når kandidaten kan re-inntas", () => {
    expect(availableResolutionActions("uncertain_ingredient_match", true)).toEqual([
      "choose_match",
      "dismiss",
      "requeue",
    ]);
  });

  it("utelater choose_match (krever re-skåring) når kandidaten ikke kan re-inntas", () => {
    // choose_match re-nøkler ingrediensen og setter alltid requeue=true; uten re-inntak ville den
    // etterlatt stale skårer (Codex P2). Den filtreres bort sammen med requeue.
    expect(availableResolutionActions("uncertain_ingredient_match", false)).toEqual(["dismiss"]);
  });

  it("tilbyr link_subrecipe + incorporate for sammensatt ingrediens når kandidaten kan re-inntas", () => {
    expect(availableResolutionActions("composite_ingredient", true)).toEqual([
      "link_subrecipe",
      "incorporate_subrecipe",
      "dismiss",
      "requeue",
    ]);
  });

  it("utelater link_subrecipe (krever re-skåring) når kandidaten ikke kan re-inntas (ADR 0121)", () => {
    // link_subrecipe setter subRecipeId og alltid requeue=true; uten re-inntak ville den etterlatt
    // stale skårer (Codex P2). Filtreres bort sammen med requeue – incorporate_subrecipe (legger bare i
    // innboksen, ingen requeue) består.
    expect(availableResolutionActions("composite_ingredient", false)).toEqual([
      "incorporate_subrecipe",
      "dismiss",
    ]);
  });
});

describe("openIssueCountByCandidate", () => {
  it("grupperer åpne problemer per kandidat", () => {
    const issues = [issue("i-1", "cand-a"), issue("i-2", "cand-a"), issue("i-3", "cand-b")];
    const counts = openIssueCountByCandidate(issues, []);
    expect(counts.get("cand-a")).toBe(2);
    expect(counts.get("cand-b")).toBe(1);
  });

  it("trekker fra problemer som har en resolusjon", () => {
    const issues = [issue("i-1", "cand-a"), issue("i-2", "cand-a")];
    const resolutions = [
      ReviewResolution.parse({
        id: "res-1",
        issueId: "i-1",
        action: "dismiss",
        createdAt: TS,
        updatedAt: TS,
      }),
    ];
    const counts = openIssueCountByCandidate(issues, resolutions);
    expect(counts.get("cand-a")).toBe(1);
  });

  it("utelater kandidater uten åpne problemer", () => {
    const issues = [issue("i-1", "cand-a")];
    const resolutions = [
      ReviewResolution.parse({
        id: "res-1",
        issueId: "i-1",
        action: "dismiss",
        createdAt: TS,
        updatedAt: TS,
      }),
    ];
    expect(openIssueCountByCandidate(issues, resolutions).has("cand-a")).toBe(false);
  });

  it("teller ikke datahull systemet fyller selv (ADR 0190)", () => {
    const dataGap = (id: string, kind: "missing_environment" | "missing_kcal_scaling") =>
      ReviewIssue.parse({
        id,
        kind,
        severity: "warning",
        subjectType: "recipe_candidate",
        candidateId: "cand-a",
        explanation: "x",
        detectedAt: TS,
      });
    const issues = [
      dataGap("i-env", "missing_environment"),
      dataGap("i-kcal", "missing_kcal_scaling"),
      issue("i-1", "cand-a"),
    ];
    expect(openIssueCountByCandidate(issues, []).get("cand-a")).toBe(1);
    expect(pendingEditorIssues(issues, []).map((item) => item.id)).toEqual(["i-1"]);
  });
});

describe("reviewResolutionSnapshot (ADR 0122)", () => {
  it("bevarer strukturert payload + kandidat-id for et audit-snapshot", () => {
    const resolution = ReviewResolution.parse({
      id: "res-1",
      issueId: "i-1",
      action: "set_quantity",
      structuredPayload: { displayQuantity: 2, displayUnit: "ss" },
      createdAt: TS,
      updatedAt: TS,
    });
    const snapshot = reviewResolutionSnapshot(resolution, "cand-a");
    expect(snapshot).toEqual({
      issueId: "i-1",
      action: "set_quantity",
      candidateId: "cand-a",
      structuredPayload: { displayQuantity: 2, displayUnit: "ss" },
    });
    // Snapshotet skal være gyldig input for en audit-hendelse (payload-kravet håndheves).
    expect(() =>
      buildReviewAuditEntry(snapshot, "applied", { id: OPTS.id, now: TS }),
    ).not.toThrow();
  });

  it("utelater tomme fritekstfelt og bevarer freeText for data-handlinger", () => {
    const resolution = ReviewResolution.parse({
      id: "res-2",
      issueId: "i-2",
      action: "borrow_data",
      freeText: "ing-mvt-sitronsaft",
      createdAt: TS,
      updatedAt: TS,
    });
    const snapshot = reviewResolutionSnapshot(resolution, "cand-b");
    expect(snapshot.freeText).toBe("ing-mvt-sitronsaft");
    expect(snapshot.structuredPayload).toBeUndefined();
    expect(snapshot.notes).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { ReviewIssue, ReviewResolution, buildReviewAuditEntry } from "@etisk-mat/domain";
import {
  buildReviewResolution,
  loadReviewIssuesForCandidate,
  openRecipeProblems,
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

describe("openRecipeProblems", () => {
  it("trekker fra problemer som har en lagret løsning", () => {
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
    expect(openRecipeProblems(issues, resolutions).map((item) => item.id)).toEqual(["i-2"]);
  });

  it("utelater datahull systemet fyller selv (ADR 0190)", () => {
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
    expect(openRecipeProblems(issues, []).map((item) => item.id)).toEqual(["i-1"]);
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

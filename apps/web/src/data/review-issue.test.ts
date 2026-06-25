import { describe, expect, it } from "vitest";
import { buildReviewResolution, loadReviewIssuesForCandidate } from "./review-issue";

const OPTS = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", now: "2026-06-25T00:00:00.000Z" };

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
    expect(() => buildReviewResolution({ issueId: "issue-1", action: "set_quantity" }, OPTS)).toThrow();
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

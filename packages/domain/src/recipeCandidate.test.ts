import { describe, expect, it } from "vitest";
import {
  MIN_ETHICS_SCORE,
  RECIPE_CANDIDATE_TRANSITIONS,
  RecipeCandidate,
  RecipeCandidateStatus,
  RejectedCandidate,
  canTransitionCandidate,
  isTerminalCandidateStatus,
  shouldRejectForEthics,
} from "./recipeCandidate";

const TS = "2026-06-12T10:00:00.000Z";

const validCandidate = {
  id: "cand-1",
  status: "discovered",
  sourceRecordId: "src-matoppskrift-no",
  sourceUrl: "https://example.com/oppskrift/linsegryte",
  fingerprint: "sha256-abc123",
  discoveredAt: TS,
  statusChangedAt: TS,
};

describe("RecipeCandidate", () => {
  it("validerer en minimal kandidat og defaulter provenanceRunIds til tom liste", () => {
    const parsed = RecipeCandidate.parse(validCandidate);
    expect(parsed.status).toBe("discovered");
    expect(parsed.provenanceRunIds).toEqual([]);
  });

  it("avviser ugyldig status og ugyldig URL", () => {
    expect(RecipeCandidate.safeParse({ ...validCandidate, status: "tygget" }).success).toBe(false);
    expect(RecipeCandidate.safeParse({ ...validCandidate, sourceUrl: "ikke-en-url" }).success).toBe(
      false,
    );
  });
});

describe("statusmaskinen (ADR 0052)", () => {
  it("alle statuser har en definert overgangsliste", () => {
    for (const status of RecipeCandidateStatus.options) {
      expect(RECIPE_CANDIDATE_TRANSITIONS[status]).toBeDefined();
    }
  });

  it("tillater den lineære løypa", () => {
    const path: [string, string][] = [
      ["discovered", "fetched"],
      ["fetched", "prefiltered"],
      ["prefiltered", "extracted"],
      ["extracted", "standardized"],
      ["standardized", "parsed"],
      ["parsed", "deduped"],
      ["deduped", "canonicalized"],
      ["canonicalized", "evidence_gathered"],
      ["evidence_gathered", "scored"],
      ["scored", "explained"],
      ["explained", "equipped"],
      ["equipped", "reviewed"],
      ["reviewed", "published"],
    ];
    for (const [from, to] of path) {
      expect(
        canTransitionCandidate(
          RecipeCandidateStatus.parse(from),
          RecipeCandidateStatus.parse(to),
        ),
      ).toBe(true);
    }
  });

  it("tillater forkastningsgrenene og re-inntak, men ikke å hoppe over steg", () => {
    expect(canTransitionCandidate("fetched", "rejected")).toBe(true); // forfilter
    expect(canTransitionCandidate("parsed", "rejected")).toBe(true); // semantisk dedup
    expect(canTransitionCandidate("scored", "rejected")).toBe(true); // etikk-gate
    expect(canTransitionCandidate("reviewed", "needs_review")).toBe(true);
    expect(canTransitionCandidate("published", "evidence_gathered")).toBe(true); // oppdateringsagenten
    expect(canTransitionCandidate("discovered", "extracted")).toBe(false);
    expect(canTransitionCandidate("extracted", "scored")).toBe(false);
    expect(canTransitionCandidate("rejected", "discovered")).toBe(false);
  });

  it("rejected er eneste terminale status", () => {
    const terminal = RecipeCandidateStatus.options.filter(isTerminalCandidateStatus);
    expect(terminal).toEqual(["rejected"]);
  });
});

describe("etikk-forkastningsterskelen", () => {
  it("forkaster under terskelen (10/100), ikke på eller over", () => {
    expect(MIN_ETHICS_SCORE).toBe(10);
    expect(shouldRejectForEthics(9.9)).toBe(true);
    expect(shouldRejectForEthics(10)).toBe(false);
    expect(shouldRejectForEthics(54)).toBe(false);
  });
});

describe("RejectedCandidate", () => {
  const base = {
    id: "rej-1",
    fingerprint: "sha256-abc123",
    rejectedAt: TS,
  };

  it("etikk-forkastning krever formulaVersion OG ethicsScore", () => {
    expect(
      RejectedCandidate.safeParse({ ...base, reason: "ethics_below_threshold" }).success,
    ).toBe(false);
    expect(
      RejectedCandidate.safeParse({
        ...base,
        reason: "ethics_below_threshold",
        ethicsScore: 4,
        formulaVersion: "ethics-recipe@1.0.0",
      }).success,
    ).toBe(true);
  });

  it("semantisk duplikat krever duplicateOfRecipeId; forfilter gjør ikke", () => {
    expect(RejectedCandidate.safeParse({ ...base, reason: "duplicate_semantic" }).success).toBe(
      false,
    );
    expect(
      RejectedCandidate.safeParse({
        ...base,
        reason: "duplicate_semantic",
        duplicateOfRecipeId: "recipe-linsegryte",
      }).success,
    ).toBe(true);
    expect(RejectedCandidate.safeParse({ ...base, reason: "duplicate_prefilter" }).success).toBe(
      true,
    );
  });
});

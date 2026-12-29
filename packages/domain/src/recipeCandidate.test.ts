import { describe, expect, it } from "vitest";
import {
  canRefetchCandidate,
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

  it("avviser ikke-http(s)-skjemaer i sourceUrl (javascript:/data:) – lenke-injeksjon", () => {
    expect(
      RecipeCandidate.safeParse({ ...validCandidate, sourceUrl: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(
      RecipeCandidate.safeParse({ ...validCandidate, sourceUrl: "data:text/html,<script>" })
        .success,
    ).toBe(false);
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
        canTransitionCandidate(RecipeCandidateStatus.parse(from), RecipeCandidateStatus.parse(to)),
      ).toBe(true);
    }
  });

  it("lar kilden hentes på nytt når oppskriften er ferdig, venter eller stoppet på kildeteksten", () => {
    expect(RecipeCandidateStatus.options.filter(canRefetchCandidate)).toEqual([
      "prefiltered",
      "extracted",
      "parsed",
      "blocked_on_ingredients",
      "published",
      "needs_review",
    ]);
  });

  it("tillater forkastningsgrenene og re-inntak, men ikke å hoppe over steg", () => {
    expect(canTransitionCandidate("fetched", "rejected")).toBe(true); // forfilter
    expect(canTransitionCandidate("prefiltered", "rejected")).toBe(true); // ekstraksjon: ikke en oppskrift (ADR 0134)
    expect(canTransitionCandidate("parsed", "rejected")).toBe(true); // semantisk dedup
    expect(canTransitionCandidate("scored", "rejected")).toBe(true); // etikk-gate
    expect(canTransitionCandidate("reviewed", "needs_review")).toBe(true);
    expect(canTransitionCandidate("needs_review", "reviewed")).toBe(true); // manuell retur
    expect(canTransitionCandidate("needs_review", "evidence_gathered")).toBe(true); // requeue-re-inntak
    expect(canTransitionCandidate("published", "evidence_gathered")).toBe(true); // oppdateringsagenten
    // Bare nye steg, uten ny skåring (ADR 20261229-st09).
    expect(canTransitionCandidate("published", "explained")).toBe(true);
    expect(canTransitionCandidate("needs_review", "explained")).toBe(true);
    expect(canTransitionCandidate("discovered", "extracted")).toBe(false);
    expect(canTransitionCandidate("extracted", "scored")).toBe(false);
    expect(canTransitionCandidate("rejected", "discovered")).toBe(false);
  });

  it("fullstendighets-gaten (ADR 0089): canonicalized kan parkeres og re-inntas/forkastes", () => {
    // canonicalized → blocked_on_ingredients (parkert) eller videre til evidence_gathered.
    expect(canTransitionCandidate("canonicalized", "blocked_on_ingredients")).toBe(true);
    expect(canTransitionCandidate("canonicalized", "evidence_gathered")).toBe(true);
    // Re-inntak (ny sjekk etter datapåfyll) og forkastning – men ALDRI til admin-review.
    expect(canTransitionCandidate("blocked_on_ingredients", "canonicalized")).toBe(true);
    expect(canTransitionCandidate("blocked_on_ingredients", "rejected")).toBe(true);
    expect(canTransitionCandidate("blocked_on_ingredients", "needs_review")).toBe(false);
    expect(canTransitionCandidate("blocked_on_ingredients", "evidence_gathered")).toBe(false);
  });

  it("mal-uten-mengder-ruten (ADR 0163/0164): canonicalized kan gå DIREKTE til needs_review", () => {
    // En rendyrket mal (alle linjer uspesifiserte) rutes til innholds-review uten skårer.
    expect(canTransitionCandidate("canonicalized", "needs_review")).toBe(true);
    // Derfra går den vanlige vurderingsløypa: requeue (set_quantity ⇒ bevis/skåring) eller forkast.
    expect(canTransitionCandidate("needs_review", "evidence_gathered")).toBe(true);
    expect(canTransitionCandidate("needs_review", "rejected")).toBe(true);
  });

  it("rejected er eneste terminale status (parkert er IKKE terminal)", () => {
    const terminal = RecipeCandidateStatus.options.filter(isTerminalCandidateStatus);
    expect(terminal).toEqual(["rejected"]);
    expect(isTerminalCandidateStatus("blocked_on_ingredients")).toBe(false);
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
    expect(RejectedCandidate.safeParse({ ...base, reason: "ethics_below_threshold" }).success).toBe(
      false,
    );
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

  it("not_a_recipe-forkastning (ADR 0134) godtas, evt. med begrunnelse i notes", () => {
    expect(RejectedCandidate.safeParse({ ...base, reason: "not_a_recipe" }).success).toBe(true);
    expect(
      RejectedCandidate.safeParse({
        ...base,
        reason: "not_a_recipe",
        notes: "ingen komplett oppskrift funnet",
      }).success,
    ).toBe(true);
  });
});

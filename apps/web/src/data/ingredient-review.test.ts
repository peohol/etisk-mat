import { describe, expect, it } from "vitest";
import { IngredientReviewDecision } from "@etisk-mat/domain";
import {
  buildIngredientReviewDecision,
  canonicalIngredientsByCategory,
  groupCanonicalByCategory,
  matchIdForDecision,
  splitReviewQueue,
  type CanonicalIngredientOption,
} from "./ingredient-review";
import type { PipelineIngredientDraftView } from "./pipeline-admin";

const TS = "2026-06-13T00:00:00.000Z";

const OPTIONS: CanonicalIngredientOption[] = [
  { id: "ing-b", canonicalName: "Brokkoli", category: "grønnsak" },
  { id: "ing-a", canonicalName: "Agurk", category: "grønnsak" },
  { id: "ing-egg", canonicalName: "Egg", category: "egg" },
];

describe("groupCanonicalByCategory", () => {
  it("grupperer etter kategori og sorterer både kategorier og navn", () => {
    const groups = groupCanonicalByCategory(OPTIONS);
    expect(groups.map((g) => g.category)).toEqual(["egg", "grønnsak"]);
    const veg = groups.find((g) => g.category === "grønnsak");
    expect(veg?.ingredients.map((i) => i.canonicalName)).toEqual(["Agurk", "Brokkoli"]);
  });
});

describe("canonicalIngredientsByCategory", () => {
  it("bygger ikke-tomme grupper fra Matvaretabellen-korpuset", () => {
    const groups = canonicalIngredientsByCategory();
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.every((g) => g.ingredients.length > 0)).toBe(true);
  });
});

const draft = (id: string, name: string): PipelineIngredientDraftView => ({
  id,
  canonicalName: name,
  category: "annet",
});

describe("splitReviewQueue", () => {
  it("skiller utkast med beslutning fra de som venter", () => {
    const drafts = [draft("ing-1", "Een"), draft("ing-2", "To"), draft("ing-3", "Tre")];
    const decision = IngredientReviewDecision.parse({
      id: "11111111-1111-4111-8111-111111111111",
      ingredientId: "ing-2",
      decision: "approved_new",
      createdAt: TS,
      updatedAt: TS,
    });
    const { pending, decided } = splitReviewQueue(drafts, [decision]);
    expect(pending.map((d) => d.id)).toEqual(["ing-1", "ing-3"]);
    expect(decided.map((d) => d.id)).toEqual(["ing-2"]);
    expect(decided[0]?.decision.decision).toBe("approved_new");
  });

  it("angrefrist (ADR 0152): ferdig vurdert vises i 24 t, deretter forsvinner raden (aldri pending)", () => {
    const drafts = [draft("ing-fersk", "Fersk"), draft("ing-gammel", "Gammel")];
    const decisionAt = (ingredientId: string, at: string) =>
      IngredientReviewDecision.parse({
        id: "11111111-1111-4111-8111-111111111111",
        ingredientId,
        decision: "approved_new",
        createdAt: at,
        updatedAt: at,
      });
    const now = "2026-07-02T12:00:00.000Z";
    const decisions = [
      decisionAt("ing-fersk", "2026-07-02T00:00:00.000Z"), // 12 t gammel → vises
      decisionAt("ing-gammel", "2026-06-30T12:00:00.000Z"), // 48 t gammel → skjules
    ];
    const { pending, decided } = splitReviewQueue(drafts, decisions, now);
    expect(decided.map((d) => d.id)).toEqual(["ing-fersk"]);
    // Den utløpte vurderingen er KONKLUSIV – utkastet dukker ikke opp som ventende igjen.
    expect(pending).toEqual([]);
  });

  it("uten now-parameter beholdes all historikk (bakoverkompatibelt)", () => {
    const drafts = [draft("ing-gammel", "Gammel")];
    const decision = IngredientReviewDecision.parse({
      id: "11111111-1111-4111-8111-111111111111",
      ingredientId: "ing-gammel",
      decision: "rejected",
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z",
    });
    expect(splitReviewQueue(drafts, [decision]).decided).toHaveLength(1);
  });
});

describe("matchIdForDecision (Codex P2: ignorer stale match-valg)", () => {
  it("beholder match-id-en kun ved matched_existing", () => {
    expect(matchIdForDecision("matched_existing", "ing-mvt-lok")).toBe("ing-mvt-lok");
  });
  it("forkaster et stale dropdown-valg ved godkjenn/avvis", () => {
    expect(matchIdForDecision("approved_new", "ing-mvt-lok")).toBe("");
    expect(matchIdForDecision("rejected", "ing-mvt-lok")).toBe("");
  });
});

describe("buildIngredientReviewDecision", () => {
  const opts = { id: "22222222-2222-4222-8222-222222222222", now: TS };

  it("bygger en gyldig approved_new-beslutning", () => {
    const d = buildIngredientReviewDecision(
      { ingredientId: "ing-x", decision: "approved_new" },
      opts,
    );
    expect(d.decision).toBe("approved_new");
    expect(d.matchedIngredientId).toBeUndefined();
  });

  it("bygger matched_existing med match-id", () => {
    const d = buildIngredientReviewDecision(
      { ingredientId: "ing-x", decision: "matched_existing", matchedIngredientId: "ing-mvt-lok" },
      opts,
    );
    expect(d.matchedIngredientId).toBe("ing-mvt-lok");
  });

  it("tomme strenger tolkes som ikke oppgitt (notes/match)", () => {
    const d = buildIngredientReviewDecision(
      { ingredientId: "ing-x", decision: "rejected", matchedIngredientId: "  ", notes: "  " },
      opts,
    );
    expect(d.matchedIngredientId).toBeUndefined();
    expect(d.notes).toBeUndefined();
  });

  it("kaster når matched_existing mangler match", () => {
    expect(() =>
      buildIngredientReviewDecision({ ingredientId: "ing-x", decision: "matched_existing" }, opts),
    ).toThrow();
  });

  it("kaster når en match settes på en ikke-match-beslutning", () => {
    expect(() =>
      buildIngredientReviewDecision(
        { ingredientId: "ing-x", decision: "approved_new", matchedIngredientId: "ing-mvt-lok" },
        opts,
      ),
    ).toThrow();
  });
});

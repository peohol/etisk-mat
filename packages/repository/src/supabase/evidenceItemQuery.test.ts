import { describe, expect, it } from "vitest";
import { matchesEvidenceQuery, type EvidenceItemRow } from "./evidenceItemRow";

function row(overrides: Partial<EvidenceItemRow> = {}): EvidenceItemRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    subject_type: "ingredient",
    subject_id: "aaaa",
    claim: "Protein: 13 g per 100 g",
    dimension: "health",
    value: 13,
    value_unit: "g_protein",
    value_unit_text: null,
    value_basis: "per_100g",
    source_snapshot_id: "22222222-2222-4222-8222-222222222222",
    confidence: 0.8,
    retrieved_at: "2026-06-07T00:00:00.000Z",
    notes: null,
    provenance_run_id: null,
    ...overrides,
  };
}

describe("matchesEvidenceQuery", () => {
  it("matcher alt når filteret er tomt", () => {
    expect(matchesEvidenceQuery(row(), {})).toBe(true);
  });

  it("krever at alle satte felt stemmer", () => {
    const r = row();
    expect(matchesEvidenceQuery(r, { subjectType: "ingredient", dimension: "health" })).toBe(true);
    expect(matchesEvidenceQuery(r, { subjectType: "recipe" })).toBe(false);
    expect(matchesEvidenceQuery(r, { subjectId: "annen" })).toBe(false);
    expect(matchesEvidenceQuery(r, { valueBasis: "per_serving" })).toBe(false);
  });

  it("skiller ingrediens- fra oppskrifts-bevis (polymorf tabell)", () => {
    const recipeRow = row({ subject_type: "recipe", subject_id: "aaaa" });
    expect(matchesEvidenceQuery(recipeRow, { subjectType: "ingredient", subjectId: "aaaa" })).toBe(
      false,
    );
  });
});

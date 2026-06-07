import { describe, expect, it } from "vitest";
import { AttributeProvenance } from "./attributeProvenance";

const base = {
  id: "attr-1",
  subjectType: "ingredient",
  subjectId: "ing-rapsolje",
  attribute: "densityGramPerMl",
  value: 0.92,
  valueUnit: "g/ml",
  evidenceIds: ["ev-1"],
  confidence: 0.6,
  createdAt: "2026-06-07T00:00:00.000Z",
};

describe("AttributeProvenance", () => {
  it("parser et gyldig attributt-provenance med bevis", () => {
    const parsed = AttributeProvenance.parse(base);
    expect(parsed.attribute).toBe("densityGramPerMl");
    expect(parsed.sourceIds).toEqual([]); // default
  });

  it("godtar kilde i stedet for bevis", () => {
    const parsed = AttributeProvenance.parse({ ...base, evidenceIds: [], sourceIds: ["src-1"] });
    expect(parsed.sourceIds).toEqual(["src-1"]);
  });

  it("avviser uten verken bevis eller kilde (ingen provenance)", () => {
    expect(() => AttributeProvenance.parse({ ...base, evidenceIds: [], sourceIds: [] })).toThrow();
  });

  it("krever confidence", () => {
    const withoutConfidence: Record<string, unknown> = { ...base };
    delete withoutConfidence.confidence;
    expect(() => AttributeProvenance.parse(withoutConfidence)).toThrow();
  });
});

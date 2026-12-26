import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "./evidence";
import { preferDbEvidence, relevantDbAdminEvidence } from "./dbAdminEvidence";

function item(id: string, subjectId: string, dimension: EvidenceItem["dimension"]): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId,
    dimension,
    claim: id,
    value: 1,
  } as EvidenceItem;
}

describe("DB-bevis i skåringen", () => {
  it("tar bare klima fra databasen", () => {
    expect(
      relevantDbAdminEvidence([item("a", "x", "environment"), item("b", "x", "price")]).map(
        (e) => e.id,
      ),
    ).toEqual(["a"]);
  });

  it("DB erstatter filbevis for samme dimensjon", () => {
    expect(
      preferDbEvidence(
        [item("f-env", "x", "environment"), item("f-hel", "x", "health")],
        [item("db-env", "x", "environment")],
      ).map((e) => e.id),
    ).toEqual(["f-hel", "db-env"]);
  });
});

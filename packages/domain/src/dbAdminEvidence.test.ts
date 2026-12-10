import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "./evidence";
import {
  dbEvidenceForIngredient,
  preferDbEvidence,
  relevantDbAdminEvidence,
} from "./dbAdminEvidence";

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

const toDbId = (fileId: string) => (fileId === "ing-bonnespirer" ? "e13bf2bf-uuid" : fileId);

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

  it("bevis på databasens UUID flyttes til fil-id-en", () => {
    const byId = new Map([["e13bf2bf-uuid", [item("u-env", "e13bf2bf-uuid", "environment")]]]);
    const result = dbEvidenceForIngredient(byId, "ing-bonnespirer", toDbId);
    expect(result.map((e) => [e.id, e.subjectId])).toEqual([["u-env", "ing-bonnespirer"]]);
  });

  it("bevis på fil-id-en går foran UUID-bevis for samme dimensjon", () => {
    const byId = new Map([
      ["ing-bonnespirer", [item("f-env", "ing-bonnespirer", "environment")]],
      ["e13bf2bf-uuid", [item("u-env", "e13bf2bf-uuid", "environment")]],
    ]);
    expect(dbEvidenceForIngredient(byId, "ing-bonnespirer", toDbId).map((e) => e.id)).toEqual([
      "f-env",
    ]);
  });
});

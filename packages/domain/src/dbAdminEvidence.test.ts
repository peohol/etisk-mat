import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "./evidence";
import { preferDbEvidence, relevantDbAdminEvidence } from "./dbAdminEvidence";

function item(
  id: string,
  subjectId: string,
  dimension: EvidenceItem["dimension"],
  valueUnit = "kg_co2e",
): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId,
    dimension,
    claim: id,
    value: 1,
    valueUnit,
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

  it("DB erstatter filbevis for samme måltall", () => {
    expect(
      preferDbEvidence(
        [item("f-env", "x", "environment"), item("f-hel", "x", "health")],
        [item("db-env", "x", "environment")],
      ).map((e) => e.id),
    ).toEqual(["f-hel", "db-env"]);
  });

  it("filbevis for andre miljømåltall beholdes når databasen fyller klima (#764)", () => {
    expect(
      preferDbEvidence(
        [
          item("f-klima", "x", "environment"),
          item("f-avskoging", "x", "environment", "biodiversity_risk"),
        ],
        [
          item("db-klima", "x", "environment"),
          item("db-vann", "x", "environment", "l_water_scarcity"),
        ],
      ).map((e) => e.id),
    ).toEqual(["f-avskoging", "db-klima", "db-vann"]);
  });

  it("avskogingsrisikoen fra koden går foran den som ble lagret ved fyllingen (#935)", () => {
    const risk = (id: string) => item(id, "x", "environment", "biodiversity_risk");
    const climate = item("db-klima", "x", "environment");
    const ids = (files: EvidenceItem[], db: EvidenceItem[]) =>
      preferDbEvidence(files, db).map((e) => e.id);
    expect(ids([risk("f-avskoging")], [climate, risk("db-avskoging")])).toEqual([
      "f-avskoging",
      "db-klima",
    ]);
    // Uten et trinn i koden gjelder det lagrede.
    expect(ids([], [climate, risk("db-avskoging")])).toEqual(["db-klima", "db-avskoging"]);
  });
});

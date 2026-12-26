import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "@etisk-mat/domain";
import { appAdminEvidenceExpansion, expandAdminEvidence } from "./admin-evidence-expansion";

const item = (
  id: string,
  subjectId: string,
  dimension: EvidenceItem["dimension"],
  value = 1,
): EvidenceItem =>
  ({
    id,
    subjectId,
    subjectType: "ingredient",
    dimension,
    value,
    valueUnit: "kg_co2e",
    valueBasis: "per_kg",
  }) as EvidenceItem;

describe("bevis for ingredienser i oppskriftsskåringen (DB foran filer)", () => {
  it("bruker bare filene når databasen er tom", () => {
    const expansion = expandAdminEvidence([item("f1", "ing-a", "environment")], []);
    expect(expansion.signature).toBe("seed");
    expect(expansion.evidenceByIngredientId.get("ing-a")?.map((e) => e.id)).toEqual(["f1"]);
  });

  it("tar med et klimatall fra databasen for en ingrediens uten filbevis", () => {
    const expansion = expandAdminEvidence([], [item("d1", "ing-mozzarella", "environment", 23.88)]);
    expect(expansion.evidenceByIngredientId.get("ing-mozzarella")?.map((e) => e.id)).toEqual([
      "d1",
    ]);
    expect(expansion.signature).not.toBe("seed");
  });

  it("lar databasen erstatte filbevis for samme ingrediens og dimensjon, men ikke andre", () => {
    const expansion = expandAdminEvidence(
      [item("f-env", "ing-a", "environment"), item("f-price", "ing-a", "price")],
      [item("d-env", "ing-a", "environment")],
    );
    expect(
      expansion.evidenceByIngredientId
        .get("ing-a")
        ?.map((e) => e.id)
        .sort(),
    ).toEqual(["d-env", "f-price"]);
  });

  it("teller ikke eldre DB-bevis for pris (prisen kommer fra prisradene)", () => {
    const expansion = expandAdminEvidence([], [item("d-price", "ing-a", "price")]);
    expect(expansion.evidenceByIngredientId.get("ing-a")).toBeUndefined();
    expect(expansion.signature).toBe("seed");
  });

  it("gir samme signatur for samme innhold uansett rekkefølge, og ny signatur når et tall endres", () => {
    const a = item("d1", "ing-a", "environment", 1);
    const b = item("d2", "ing-b", "environment", 2);
    expect(expandAdminEvidence([], [a, b]).signature).toBe(
      expandAdminEvidence([], [b, a]).signature,
    );
    expect(expandAdminEvidence([], [a, { ...b, value: 3 }]).signature).not.toBe(
      expandAdminEvidence([], [a, b]).signature,
    );
    // Confidence leses av miljø- og etikkskåren, så den må også gi ny signatur.
    expect(expandAdminEvidence([], [a, { ...b, confidence: 0.4 }]).signature).not.toBe(
      expandAdminEvidence([], [a, { ...b, confidence: 0.8 }]).signature,
    );
    // Samme innhold med nøklene i annen rekkefølge gir samme signatur.
    const reordered = Object.fromEntries(Object.entries(b).reverse()) as EvidenceItem;
    expect(expandAdminEvidence([], [a, reordered]).signature).toBe(
      expandAdminEvidence([], [a, b]).signature,
    );
  });

  it("tar med klimabevis lagret på en kjent ingrediens' database-id, på fil-id-en", () => {
    const toDbId = (id: string) => (id === "ing-bonnespirer" ? "e13bf2bf-uuid" : id);
    const db = [item("u-env", "e13bf2bf-uuid", "environment", 1.79)];
    const withBridge = expandAdminEvidence([], db, { fileIds: ["ing-bonnespirer"], toDbId });
    expect(
      withBridge.evidenceByIngredientId.get("ing-bonnespirer")?.map((e) => [e.id, e.subjectId]),
    ).toEqual([["u-env", "ing-bonnespirer"]]);
    expect(
      expandAdminEvidence([], db).evidenceByIngredientId.get("ing-bonnespirer"),
    ).toBeUndefined();
  });

  it("appens oppslag bruker id-broen: bevis på databasens UUID teller på fil-id-en", () => {
    // UUID-en er databasens rad for Bønnespirer (live-ingredienssiden lagrer på den).
    const dbId = "e13bf2bf-0389-59dd-9087-9a8fa7669b6f";
    const expansion = appAdminEvidenceExpansion([item("u1", dbId, "environment", 1.79)]);
    expect(
      expansion.evidenceByIngredientId.get("ing-bonnespirer")?.map((e) => [e.id, e.value]),
    ).toEqual([["u1", 1.79]]);
  });
});

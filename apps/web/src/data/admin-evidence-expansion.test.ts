import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "@etisk-mat/domain";
import {
  appAdminEvidenceExpansion,
  expandAdminEvidence,
  scoredDbAdminEvidenceByIngredientId,
} from "./admin-evidence-expansion";
import { ingredientImpactEvidence } from "./ingredient-impact";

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

  it("lar databasen erstatte filbevis for samme ingrediens og måltall, men ikke andre", () => {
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

  it("appens oppslag leser bevis på databasens UUID på fil-id-en", () => {
    // UUID-en er databasens rad for Bønnespirer (live-ingredienssiden lagrer på den).
    const dbId = "e13bf2bf-0389-59dd-9087-9a8fa7669b6f";
    const expansion = appAdminEvidenceExpansion([item("u1", dbId, "environment", 1.79)]);
    const climate = expansion.evidenceByIngredientId
      .get("ing-bonnespirer")
      ?.filter((e) => e.valueUnit === "kg_co2e");
    expect(climate?.map((e) => [e.id, e.value])).toEqual([["u1", 1.79]]);
  });
});

describe("samme miljøbevis i oppskriftene og på ingredienssiden (#764)", () => {
  // Klima, økotoksisitet og vann for smør (AGRIBALYSE), slik agentkøen lagret dem 26.12.2026.
  const smor = [
    { ...item("db-klima", "ing-mvt-smor", "environment", 7.88) },
    { ...item("db-tox", "ing-mvt-smor", "environment", 99.9), valueUnit: "ctue_ecotox" },
    { ...item("db-vann", "ing-mvt-smor", "environment", 859), valueUnit: "l_water_scarcity" },
  ] as EvidenceItem[];
  const inRecipes = (db: EvidenceItem[], id: string) =>
    (appAdminEvidenceExpansion(db).evidenceByIngredientId.get(id) ?? []).filter(
      (e) => e.dimension === "environment",
    );
  const onIngredientPage = (db: EvidenceItem[], id: string) =>
    ingredientImpactEvidence(id, new Map(), scoredDbAdminEvidenceByIngredientId(db)).environment;

  it("smør har klima fra databasen og avskogingsrisiko fra filene", () => {
    expect(inRecipes(smor, "ing-mvt-smor").map((e) => [e.valueUnit, e.value])).toEqual([
      ["biodiversity_risk", 55],
      ["kg_co2e", 7.88],
      ["ctue_ecotox", 99.9],
      ["l_water_scarcity", 859],
    ]);
    expect(onIngredientPage(smor, "ing-mvt-smor")).toEqual(inRecipes(smor, "ing-mvt-smor"));
  });

  it("cashew har det rettede avskogingstrinnet, selv om databasen har det gamle (#935)", () => {
    const db = [
      {
        ...item("db-risk", "ing-mvt-cashewnotter", "environment", 80),
        valueUnit: "biodiversity_risk",
      },
    ] as EvidenceItem[];
    const risks = inRecipes(db, "ing-mvt-cashewnotter").filter(
      (e) => e.valueUnit === "biodiversity_risk",
    );
    expect(risks.map((e) => e.value)).toEqual([40]);
    expect(onIngredientPage(db, "ing-mvt-cashewnotter")).toEqual(
      inRecipes(db, "ing-mvt-cashewnotter"),
    );
  });

  it("et klimatall i databasen erstatter filenes, så det aldri telles to ganger", () => {
    const db = [item("db-klima", "ing-mvt-gulrot", "environment", 0.9)];
    const evidence = inRecipes(db, "ing-mvt-gulrot");
    expect(evidence.filter((e) => e.valueUnit === "kg_co2e").map((e) => e.id)).toEqual([
      "db-klima",
    ]);
    // De andre miljøtallene for gulrot står i filene og beholdes.
    expect(evidence.length).toBeGreaterThan(1);
    expect(onIngredientPage(db, "ing-mvt-gulrot")).toEqual(evidence);
  });
});

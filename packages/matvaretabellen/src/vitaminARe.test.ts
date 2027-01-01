import { describe, expect, it } from "vitest";
import { MATVARETABELLEN_TABLE } from "./nutritionTable";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "./snapshot";
import { buildVitaminATable, vitaminAReOf, vitaminATableDate } from "./vitaminARe";

const row = (foodId: string) => ({
  ...matvaretabellenTestSnapshot.rows[0]!.raw,
  foodId,
});
const vitaminA = (raw: ReturnType<typeof row>) =>
  MATVARETABELLEN_TABLE.nutrients(raw).find((item) => item.valueUnit === "µg_vitamin_a_re");

describe("vitamin A i RE (#846)", () => {
  it("er tallet Matvaretabellen oppgir: kokt brokkoli har 22 µg RE per 100 g", () => {
    expect(vitaminAReOf("06.725")).toEqual({ quantity: 22, unit: "RE", sourceId: "MI0322" });
  });

  it("legges til rader som ble hentet uten, med datoen det ble hentet", () => {
    const found = vitaminA(row("06.725"));
    expect(found?.quantity).toBe(22);
    expect(found?.notes).toContain(vitaminATableDate);
  });

  it("leses fra raden selv når den har tallet", () => {
    const raw = row("06.725");
    const own = { nutrientId: "Vit A RE", sourceId: "MI0322", quantity: 25, unit: "RE" };
    expect(vitaminA({ ...raw, constituents: [...raw.constituents, own] })).toMatchObject({
      quantity: 25,
      notes: "Matvaretabellen-kildekode for verdien: MI0322.",
    });
  });

  it("mangler når Matvaretabellen ikke oppgir det, og er da ikke 0", () => {
    expect(vitaminA(row("12.116"))).toBeUndefined();
  });

  it("finnes for alle ingrediensene som har vitamin A i RAE", () => {
    const having = (unit: string) =>
      matvaretabellenImport.evidence
        .filter((item) => item.valueUnit === unit)
        .map((item) => item.subjectId)
        .sort();
    expect(having("µg_vitamin_a_re")).toEqual(having("µg_vitamin_a_rae"));
  });

  it("godtar ikke tall i en annen enhet", () => {
    const food = (unit: string) => [
      { foodId: "1", constituents: [{ nutrientId: "Vit A RE", sourceId: "x", quantity: 1, unit }] },
    ];
    const at = "2027-01-01T00:00:00.000Z";
    expect(buildVitaminATable(food("RE"), at).foods).toEqual({ "1": [1, "x"] });
    expect(() => buildVitaminATable(food("RAE"), at)).toThrow("Uventet enhet");
  });
});

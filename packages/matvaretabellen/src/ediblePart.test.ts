import { describe, expect, it } from "vitest";
import { buildEdiblePartTable, ediblePartFor } from "./ediblePart";
import { matvaretabellenImport } from "./index";

const CODES = new Map([["420a", "Beregnet"]]);
const AT = "2026-12-26T06:33:41.000Z";

describe("spiselig andel fra Matvaretabellen (#645)", () => {
  it.each([
    // Lest av på matvaretabellen.no 26.12.2026.
    ["06.543", 0.46, "420a"], // vannmelon
    ["02.001", 0.88, "400a"], // egg
  ])("%s har %d fra kildekode %s", (foodId, fraction, sourceId) => {
    expect(ediblePartFor(foodId)).toMatchObject({ fraction, sourceId });
  });

  it("en matvare uten verdi er ukjent, aldri 100 %", () => {
    const table = buildEdiblePartTable(
      [
        { foodId: "02", ediblePart: { percent: 46, sourceId: "420a" } },
        { foodId: "01" },
        { foodId: "03", ediblePart: { percent: 46 } },
      ],
      CODES,
      AT,
    );
    expect(table.foods).toEqual({ "02": { percent: 46, sourceId: "420a" } });
    expect(table._meta.foodsWithoutValue).toEqual(["01", "03"]);
    expect(ediblePartFor("finnes-ikke")).toBeUndefined();
  });

  it("avviser andeler uten kildebeskrivelse og umulige prosenter", () => {
    const build = (percent: number, sourceId: string) => () =>
      buildEdiblePartTable([{ foodId: "01", ediblePart: { percent, sourceId } }], CODES, AT);
    expect(build(46, "ukjent")).toThrow();
    expect(build(0, "420a")).toThrow();
    expect(build(101, "420a")).toThrow();
  });

  it("korpuset har andelen fra tabellen", () => {
    const byId = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i.edibleFraction]));
    expect(byId.get("ing-mvt-vannmelon")).toBe(0.46);
    expect(byId.get("ing-mvt-egg")).toBe(0.88);
  });
});

import { describe, expect, it } from "vitest";
import { buildEdiblePartTable, ediblePartFor, soldEdibleFractionByFoodId } from "./ediblePart";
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
        { foodId: "02", foodName: "B", ediblePart: { percent: 46, sourceId: "420a" } },
        { foodId: "01", foodName: "A" },
        { foodId: "03", foodName: "C", ediblePart: { percent: 46 } },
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
      buildEdiblePartTable(
        [{ foodId: "01", foodName: "A", ediblePart: { percent, sourceId } }],
        CODES,
        AT,
      );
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

describe("andel av varen slik den selges, når matvaren er uten skinn (#886)", () => {
  /*
   * Fasit regnet for hånd fra stykkvektene i Matvaretabellen, som ikke brukes av koden. Spiselig vekt med og
   * uten skinn delt på andelen gir vekten med bein. Hel kylling: 990 ÷ 0,71 = 1394,4 g og 785 ÷ 0,66 = 1189,4 g,
   * så beinet er 404,4 g begge veier, og 785 ÷ 1394,4 = 0,563 av den kjøpte varen er kjøtt uten skinn.
   */
  it.each([
    ["hel", "03.292", 785 / (990 / 0.71)],
    ["lår", "03.332", 140 / (170 / 0.78)],
    ["lårklubbe", "03.334", 60 / (70 / 0.69)],
    ["overlår", "03.333", 80 / (100 / 0.85)],
  ])("%s stemmer med stykkvektene", (_name, foodId, expected) => {
    // Begge er avrundet i kilden: prosentene til hele, stykkvektene til nærmeste 5 g.
    expect(Math.abs(soldEdibleFractionByFoodId.get(foodId)! - expected)).toBeLessThan(0.02);
  });

  it("hel kylling: 0,66 × 0,29 ÷ 0,34 = 0,562941", () => {
    expect(soldEdibleFractionByFoodId.get("03.292")).toBeCloseTo(0.562941, 6);
  });

  it("andre varer selges slik de er, og ediblePart er uendret for alle", () => {
    expect(soldEdibleFractionByFoodId.get("03.225")).toBe(0.78); // lår med skinn
    expect(soldEdibleFractionByFoodId.get("03.205")).toBe(1); // filet uten skinn og bein
    expect(soldEdibleFractionByFoodId.get("06.543")).toBe(0.46); // vannmelon
    expect(ediblePartFor("03.332")?.fraction).toBe(0.74);
  });

  it("kobler bare samme vare med skinn, og bare når begge har bein", () => {
    const food = (foodId: string, foodName: string, percent: number) => ({
      foodId,
      foodName,
      ediblePart: { percent, sourceId: "420a" },
    });
    const { foods } = buildEdiblePartTable(
      [
        food("1", "Kylling, hel, uten skinn, rå", 66),
        food("2", "Kylling, hel, med skinn, rå", 71),
        food("3", "Kylling, hel, uten skinn, ovnsstekt", 70),
        food("4", "And, kjøtt uten skinn, rå", 100),
        food("5", "And, kjøtt med skinn, rå", 100),
      ],
      CODES,
      AT,
    );
    const links = Object.entries(foods).map(([id, { withSkinFoodId }]) => [id, withSkinFoodId]);
    expect(links).toEqual([
      ["1", "2"],
      ["2", undefined],
      ["3", undefined],
      ["4", undefined],
      ["5", undefined],
    ]);
  });
});

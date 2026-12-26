import { describe, expect, it } from "vitest";
import { IngredientCategory } from "@etisk-mat/domain";
import { computeSnapshotHash } from "../snapshotHash";
import {
  parentSsbGroup,
  SSB_GROUP_BY_CATEGORY,
  SSB_GROUP_BY_INGREDIENT,
  SSB_PRICE_GROUP_CODES,
  ssbGroupFor,
} from "./ingredientGroups";
import { SsbPriceIndexSnapshot } from "./rawSchema";
import { ssbPriceIndexSnapshot } from "./snapshot";

const { _meta, months, rows } = ssbPriceIndexSnapshot;

describe("SSB-indeksen (kildebelagt, KUN price)", () => {
  it("er et kontrollert utvalg fra SSB med attribusjon og reproduserbar hash", () => {
    expect(_meta).toMatchObject({ isFullImport: false, sourceRecordId: "src-ssb", tableId: "14700" });
    expect(_meta.attribution).toContain("SSB");
    expect(_meta.license).toMatch(/NLOD|CC BY/);
    expect(computeSnapshotHash({ months, rows })).toBe(_meta.snapshotHash);
  });

  it("har alle gruppene ingrediensene er koblet til, også gruppene over", () => {
    expect(rows.map((row) => row.groupCode)).toEqual([...SSB_PRICE_GROUP_CODES]);
  });

  it("avviser måneder i feil rekkefølge og serier med feil lengde", () => {
    const valid = (snapshot: unknown) => SsbPriceIndexSnapshot.safeParse(snapshot).success;
    expect(valid(ssbPriceIndexSnapshot)).toBe(true);
    expect(valid({ _meta, months: [...months].reverse(), rows })).toBe(false);
    expect(valid({ _meta, months: months.slice(1), rows })).toBe(false);
  });
});

describe("koblingen mellom ingrediens og SSB-gruppe", () => {
  it("bruker egen kobling, ellers kategorien, ellers alle matvarer", () => {
    expect(ssbGroupFor("ing-mvt-tomat", "grønnsak")).toBe(SSB_GROUP_BY_INGREDIENT["ing-mvt-tomat"]);
    expect(ssbGroupFor("ing-ny", "egg")).toBe(SSB_GROUP_BY_CATEGORY.egg);
    expect(ssbGroupFor("ing-ny")).toBe("01.1");
    for (const category of IngredientCategory.options) {
      expect(SSB_PRICE_GROUP_CODES).toContain(ssbGroupFor("ing-ny", category));
    }
  });

  it("går oppover i SSBs inndeling og stopper på matvarer eller drikkevarer", () => {
    expect(parentSsbGroup("01.1.7.2_2")).toBe("01.1.7.2");
    expect(parentSsbGroup("01.1.7.2")).toBe("01.1.7");
    expect(parentSsbGroup("01.1.7")).toBe("01.1");
    expect(parentSsbGroup("01.1")).toBeNull();
    expect(parentSsbGroup("01.2")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { addDays, type IngredientPack } from "@etisk-mat/domain";
import type { PackagedNeed } from "@/lib/shopping-list/packaged";
import { packagedItems, usesLeftover, type DatedUse } from "./packages";

/* Oppdiktede mengder, regnet for hånd. En boks kokosmelk koster 20 kroner og holder tre dager etter åpning. */

const MONDAY = "2027-01-04";
const CAN: IngredientPack = { unit: "boks", netGrams: 400, basis: "judged" };
const coconut = (amount: number): [string, PackagedNeed] => [
  "kokosmelk",
  { amount, nok: 20, pack: CAN, shortfall: 0.05 },
];
const meal = (day: number, ...needs: [string, PackagedNeed][]): DatedUse => ({
  date: addDays(MONDAY, day),
  day,
  needs: new Map(needs),
});
const known = { keepsDaysOf: () => 3 };

describe("det som er åpnet før perioden", () => {
  const items = (before: DatedUse[]) =>
    packagedItems(before, [new Map([coconut(0.5)])], known).get("kokosmelk");

  it("er med når det fortsatt holder", () => {
    expect(items([meal(-2, coconut(0.5))])).toMatchObject({
      nok: 20,
      keepsDays: 3,
      atHome: 0.5,
      atHomeSince: -2,
    });
  });

  it("er ikke med når det er for gammelt, brukt opp eller ukjent", () => {
    expect(items([meal(-4, coconut(0.5))])).not.toHaveProperty("atHome");
    expect(items([meal(-2, coconut(0.5)), meal(-1, coconut(0.5))])).not.toHaveProperty("atHome");
    expect(items([])).not.toHaveProperty("atHome");
    expect(
      packagedItems([], [new Map([coconut(0.5)])], { keepsDaysOf: () => undefined }).size,
    ).toBe(0);
  });

  it("regnes ikke uten pris, for da vet vi ikke hva som går tapt", () => {
    const unpriced = new Map([["kokosmelk", { amount: 0.5, pack: CAN, shortfall: 0.05 }]]);
    expect(packagedItems([], [unpriced], known).size).toBe(0);
  });
});

describe("forklaringen på en middag som bruker en åpnet pakke", () => {
  const monday = meal(0, coconut(0.5));
  const openedOn = (day: number, amount: number) =>
    usesLeftover(meal(day, coconut(amount)), [monday], known).map((use) => use.openedOn);

  it("nevner dagen pakken ble åpnet", () => {
    expect(openedOn(3, 0.5)).toEqual([MONDAY]);
  });

  it("sier ingenting når resten ikke holder, eller når det må kjøpes like mye likevel", () => {
    expect(openedOn(4, 0.5)).toEqual([]);
    expect(openedOn(2, 1)).toEqual([]);
  });

  it("nevner den når den sparer en av to nye bokser", () => {
    expect(openedOn(2, 1.5)).toEqual([MONDAY]);
  });
});

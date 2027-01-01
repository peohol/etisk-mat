import { describe, expect, it } from "vitest";
import type { CandidateLine } from "./candidates";
import {
  addPurchaseNeeds,
  partOfNeed,
  purchaseFor,
  purchaseNeed,
  unitsNeeded,
  withUnits,
} from "./purchase";
import type { IngredientPack, LineQuantityRule } from "./rules";

const box = (netGrams: number, drainedGrams?: number): IngredientPack => ({
  unit: "boks",
  netGrams,
  ...(drainedGrams === undefined ? {} : { drainedGrams }),
  basis: "judged",
});

const line = (
  change: Partial<Omit<CandidateLine, "rule">> & { rule?: Partial<LineQuantityRule> },
): CandidateLine => ({
  displayUnit: "g",
  ...change,
  rule: {
    tolerance: { up: 0.2, down: 0.2 },
    divisible: "half",
    leftover: "none",
    ...change.rule,
  },
});
const grams = (displayQuantity: number, rule: Partial<LineQuantityRule>, change = {}) =>
  line({ displayQuantity, rule, ...change });

/** «2×400 + 1×200», eller «3» for løse stykker. */
const buy = (...lines: CandidateLine[]) => {
  const purchase = purchaseFor(lines.map((item) => purchaseNeed(item, 1)).reduce(addPurchaseNeeds));
  return (
    purchase &&
    purchase.units
      .map(({ count, pack }) => (pack ? `${count}×${pack.netGrams ?? pack.netMl}` : `${count}`))
      .join(" + ")
  );
};

describe("det man må kjøpe", () => {
  it("runder summen opp til hele pakninger, ikke hver rett for seg", () => {
    const packs = [box(400)];
    // 150 + 200 g er én boks. Hver for seg ville det blitt to.
    expect(buy(grams(150, { packs }), grams(200, { packs }))).toBe("1×400");
    expect(buy(grams(1000, { packs }))).toBe("3×400");
    // 10 g for lite merkes ikke, 60 g gjør det.
    expect(buy(grams(410, { packs }))).toBe("1×400");
    expect(buy(grams(460, { packs }))).toBe("2×400");
  });

  it("velger størrelsene som gir minst til overs, uten mange små pakninger", () => {
    expect(buy(grams(1000, { packs: [box(400), box(200)] }))).toBe("2×400 + 1×200");
    expect(buy(grams(900, { packs: [box(100), box(1000)] }))).toBe("1×1000");
    expect(buy(grams(100, { packs: [box(1000), box(500)] }))).toBe("1×500");
  });

  it("regner uten væske når den helles av", () => {
    const packs = [box(400, 240)];
    // 480 g kikerter uten væske er to bokser à 240 g. Med væsken i boksen er 480 g bare litt over én.
    expect(buy(grams(480, { packs }, { liquid: "drained" }))).toBe("2×400");
    expect(buy(grams(800, { packs }, { liquid: "drained", edibleFraction: 0.6 }))).toBe("2×400");
    expect(buy(grams(480, { packs: [box(400)] }, { liquid: "drained" }))).toBeNull();
  });

  it("regner vekten av ost i lake som selve osten når oppskriften ikke sier noe om laken", () => {
    const pack: IngredientPack = { ...box(225, 125), unit: "pakke" };
    // 142 g ost er mer enn de 125 g i én pakke, selv om pakken veier 225 g med laken.
    expect(buy(grams(142, { packs: [pack], weighedDrained: true }))).toBe("2×225");
    expect(buy(grams(71, { packs: [pack], weighedDrained: true }))).toBe("1×225");
    expect(buy(grams(71, { packs: [pack] }))).toBeNull();
  });

  it("bruker antallet når oppskriften teller bokser og tettheten er ukjent", () => {
    const packs: IngredientPack[] = [{ unit: "boks", netMl: 400, basis: "judged" }];
    const cans = (displayQuantity: number, change: Partial<CandidateLine>) =>
      line({
        displayUnit: "stk",
        displayQuantity,
        countedUnit: "boks",
        rule: { packs },
        ...change,
      });
    expect(buy(cans(1, { canonicalGrams: 380 }))).toBe("1×400");
    expect(buy(cans(1.5, { canonicalGrams: 570 }), cans(1, {}))).toBe("3×400");
    // En boks på 800 g er ikke en boks på 400 ml, og en pose er ikke en boks.
    expect(buy(cans(1, { canonicalGrams: 800 }))).toBeNull();
    expect(buy(cans(1, { countedUnit: "pose" }))).toBeNull();
  });

  it("velger samme størrelse som oppskriften når flere dekker behovet", () => {
    const packs = [box(390), box(400)];
    expect(buy(grams(400, { packs }))).toBe("1×400");
    expect(buy(grams(390, { packs }))).toBe("1×390");
    expect(buy(grams(1040, { packs }))).toBe("3×390");
  });

  it("legger sammen delte stykker og regner vekt om med stykkvekten", () => {
    const rule = { loose: true } as const;
    const half = line({ displayUnit: "stk", displayQuantity: 0.5, gramPerPiece: 150, rule });
    expect(buy(half)).toBe("1");
    expect(buy(half, half)).toBe("1");
    // 0,5 + 300 / 150 = 2,5 stk.
    expect(buy(half, grams(300, rule, { gramPerPiece: 150 }))).toBe("3");
  });

  it("sier ikke noe om innkjøpet når vi ikke vet hvordan varen selges", () => {
    expect(buy(grams(300, {}))).toBeNull();
    expect(buy(line({ displayUnit: "stk", displayQuantity: 2, gramPerPiece: 100 }))).toBeNull();
    // Den ene retten oppgir gram, og stykkvekten er ukjent.
    const rule = { loose: true } as const;
    const two = line({ displayUnit: "stk", displayQuantity: 2, rule });
    expect(buy(two)).toBe("2");
    expect(buy(two, grams(300, rule))).toBeNull();
  });

  it("oppgir hvor mye mer man kjøper enn man trenger", () => {
    const need = purchaseNeed(grams(300, { packs: [box(500)] }), 1);
    expect(purchaseFor(need)!.ratio).toBeCloseTo(5 / 3);
    expect(purchaseFor(partOfNeed(need, 0.5))!.ratio).toBeCloseTo(10 / 3);
    expect(purchaseFor(partOfNeed(need, 0))).toBeNull();
  });

  it("teller pakker bare når de er omtrent like store", () => {
    const needOf = (packs: IngredientPack[], amount: number) =>
      purchaseNeed(grams(amount, { packs }), 1);
    expect(unitsNeeded(needOf([box(400)], 200))).toMatchObject({ count: 0.5 });
    expect(unitsNeeded(needOf([box(400), box(390)], 200))).toMatchObject({ count: 0.5 });
    // 200 g er en femdel av det ene begeret og to tredeler av det andre. Vi vet ikke hvilket som er åpnet.
    expect(unitsNeeded(needOf([box(1000), box(300)], 200))).toBeNull();
  });

  it("legger til og trekker fra pakker, også når kjøpet blander to nesten like størrelser", () => {
    const pack = box(400);
    const counts = (units: { count: number; pack?: IngredientPack }[], extra: number) =>
      withUnits({ units, ratio: 1 } as Parameters<typeof withUnits>[0], extra);
    expect(counts([{ count: 2, pack }], 1)).toMatchObject({ units: [{ count: 3 }], ratio: 1.5 });
    const mixed = [
      { count: 2, pack },
      { count: 1, pack: box(390) },
    ];
    expect(counts(mixed, 1).units.map(({ count }) => count)).toEqual([2, 2]);
    expect(counts(mixed, -1).units.map(({ count }) => count)).toEqual([2]);
    expect(counts(mixed, -5).units.map(({ count }) => count)).toEqual([1]);
  });

  it("holder seg innenfor en streng toleranse", () => {
    const strict = { tolerance: { up: 0.02, down: 0.02 }, packs: [box(50)] };
    expect(buy(grams(52, strict))).toBe("2×50");
  });
});

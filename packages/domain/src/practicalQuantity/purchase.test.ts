import { describe, expect, it } from "vitest";
import type { CandidateLine } from "./candidates";
import { addPurchaseNeeds, partOfNeed, purchaseFor, purchaseNeed } from "./purchase";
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

  it("holder seg innenfor en streng toleranse", () => {
    const strict = { tolerance: { up: 0.02, down: 0.02 }, packs: [box(50)] };
    expect(buy(grams(52, strict))).toBe("2×50");
  });
});

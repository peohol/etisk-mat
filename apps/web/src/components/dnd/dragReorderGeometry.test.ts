import { describe, expect, it } from "vitest";
import {
  arrangementsEqual,
  buildReorderArrangement,
  computeReorderTarget,
  type ReorderItemRect,
} from "./dragReorderGeometry";

/** Bygg en frossen layout med jevnhøye felter i gitte baner. */
function frame(
  entries: Array<{ id: string; lane: string; top: number; height?: number }>,
): ReorderItemRect[] {
  return entries.map((entry) => {
    const height = entry.height ?? 60;
    return { id: entry.id, lane: entry.lane, top: entry.top, bottom: entry.top + height, height };
  });
}

const getId = (item: { id: string }) => item.id;

describe("computeReorderTarget – kant-basert 1/3-terskel innen én bane", () => {
  // a: 0–60, b: 60–120, c: 120–180 (alle høyde 60, bane "L").
  const single = frame([
    { id: "a", lane: "L", top: 0 },
    { id: "b", lane: "L", top: 60 },
    { id: "c", lane: "L", top: 120 },
  ]);

  it("blir liggende når feltet ikke har flyttet seg", () => {
    // a på sin plass (0–60).
    expect(computeReorderTarget(single, "a", 0, 60)).toEqual({ lane: "L", index: 0 });
  });

  it("bytter nedover først når nedre kant passerer øvre 1/3 av feltet under", () => {
    // b.top + 1/3 = 60 + 20 = 80. Nedre kant må nå 80 → a må ha flyttet 20 ned (top 20, bottom 80).
    expect(computeReorderTarget(single, "a", 19, 79)).toEqual({ lane: "L", index: 0 }); // ikke ennå
    expect(computeReorderTarget(single, "a", 20, 80)).toEqual({ lane: "L", index: 1 }); // bytter
  });

  it("bytter oppover først når øvre kant passerer nedre 1/3 av feltet over", () => {
    // Drar c (120–180) opp. b.bottom − 1/3 = 120 − 20 = 100. Øvre kant må ned til 100.
    expect(computeReorderTarget(single, "c", 101, 161)).toEqual({ lane: "L", index: 2 }); // ikke ennå
    expect(computeReorderTarget(single, "c", 100, 160)).toEqual({ lane: "L", index: 1 }); // bytter (før b)
  });

  it("lander nederst når feltet er dratt langt ned", () => {
    expect(computeReorderTarget(single, "a", 150, 210)).toEqual({ lane: "L", index: 2 });
  });
});

describe("computeReorderTarget – på tvers av baner", () => {
  // Bane L: a 0–60, b 60–120. Bane R: c 200–260 (visuelt gap imellom).
  const twoLane = frame([
    { id: "a", lane: "L", top: 0 },
    { id: "b", lane: "L", top: 60 },
    { id: "c", lane: "R", top: 200 },
  ]);

  it("holder seg i enden av forrige bane mens feltet er i gapet", () => {
    // a dratt ned forbi b, men nedre kant ikke nådd øvre 1/3 av c (220). Banen L uten a = [b] → indeks 1.
    expect(computeReorderTarget(twoLane, "a", 140, 200)).toEqual({ lane: "L", index: 1 });
  });

  it("flytter til neste bane når nedre kant passerer øvre 1/3 av det første feltet der", () => {
    // c.top + 20 = 220. Nedre kant 220 → bytter inn i R.
    expect(computeReorderTarget(twoLane, "a", 160, 220)).toEqual({ lane: "R", index: 1 });
  });

  it("flytter oppover til forrige bane", () => {
    // Drar c opp forbi b: b.bottom − 20 = 100. Øvre kant ned til 100.
    expect(computeReorderTarget(twoLane, "c", 100, 160)).toEqual({ lane: "L", index: 1 });
  });
});

describe("buildReorderArrangement", () => {
  const snapshot = {
    L: [{ id: "a" }, { id: "b" }, { id: "c" }],
    R: [{ id: "d" }],
    E: [] as { id: string }[],
  };
  const lanes = ["L", "R", "E"] as const;

  it("flytter et element innen banen uten å mutere øyeblikksbildet", () => {
    const next = buildReorderArrangement(snapshot, lanes, getId, "a", { lane: "L", index: 2 });
    expect(next.L!.map(getId)).toEqual(["b", "c", "a"]);
    expect(snapshot.L.map(getId)).toEqual(["a", "b", "c"]);
  });

  it("flytter et element til en annen bane", () => {
    const next = buildReorderArrangement(snapshot, lanes, getId, "c", { lane: "R", index: 0 });
    expect(next.L!.map(getId)).toEqual(["a", "b"]);
    expect(next.R!.map(getId)).toEqual(["c", "d"]);
  });

  it("flytter et element til en tom bane", () => {
    const next = buildReorderArrangement(snapshot, lanes, getId, "d", { lane: "E", index: 0 });
    expect(next.R!.map(getId)).toEqual([]);
    expect(next.E!.map(getId)).toEqual(["d"]);
  });
});

describe("arrangementsEqual", () => {
  const lanes = ["L"] as const;
  it("kjenner igjen lik og ulik rekkefølge", () => {
    const base = { L: [{ id: "a" }, { id: "b" }] };
    const same = { L: [{ id: "a" }, { id: "b" }] };
    const swapped = { L: [{ id: "b" }, { id: "a" }] };
    expect(arrangementsEqual(base, same, lanes, getId)).toBe(true);
    expect(arrangementsEqual(base, swapped, lanes, getId)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  arrangementsEqual,
  buildStepArrangement,
  computeStepTarget,
  type StepFrameEntry,
} from "./stepDragReorder";

const PHASES = ["Forberedelser", "Tilbereding", "Servering"] as const;

/** Bygg en frossen layout med jevnhøye felter i gitte faser. */
function frame(
  entries: Array<{ id: string; phase: string; top: number; height?: number }>,
): StepFrameEntry[] {
  return entries.map((entry) => {
    const height = entry.height ?? 60;
    return { id: entry.id, phase: entry.phase, top: entry.top, bottom: entry.top + height, height };
  });
}

describe("computeStepTarget – 1/3-terskel innen samme fase", () => {
  const single = frame([
    { id: "a", phase: "Forberedelser", top: 0 },
    { id: "b", phase: "Forberedelser", top: 60 },
    { id: "c", phase: "Forberedelser", top: 120 },
  ]);

  it("blir liggende når pekeren er over sitt eget felt", () => {
    expect(computeStepTarget(single, "a", 10)).toEqual({ phase: "Forberedelser", index: 0 });
  });

  it("bytter IKKE før pekeren har passert 1/3 ned i nabofeltet", () => {
    // b starter på 60, 1/3 = 80. 79 er akkurat før terskelen.
    expect(computeStepTarget(single, "a", 79)).toEqual({ phase: "Forberedelser", index: 0 });
  });

  it("bytter når pekeren har passert 1/3 ned i nabofeltet", () => {
    // 80 = 60 + 20 (1/3 av 60). Nå smetter b opp og a lander etter b.
    expect(computeStepTarget(single, "a", 80)).toEqual({ phase: "Forberedelser", index: 1 });
  });

  it("lander helt nederst når pekeren er langt ned", () => {
    expect(computeStepTarget(single, "a", 200)).toEqual({ phase: "Forberedelser", index: 2 });
  });

  it("bytter oppover med samme 1/3-terskel fra bunnen av feltet over", () => {
    // Drar c (topp 120). Feltet b: bunn 120, 1/3 = 20 → terskel 100.
    expect(computeStepTarget(single, "c", 101)).toEqual({ phase: "Forberedelser", index: 2 }); // uendret
    expect(computeStepTarget(single, "c", 100)).toEqual({ phase: "Forberedelser", index: 1 }); // før b
  });
});

describe("computeStepTarget – på tvers av faser", () => {
  // To faser med et visuelt gap imellom (fase-overskrift o.l.).
  const twoPhase = frame([
    { id: "a", phase: "Forberedelser", top: 0 },
    { id: "b", phase: "Forberedelser", top: 60 },
    { id: "c", phase: "Tilbereding", top: 200 },
  ]);

  it("holder seg i enden av forrige fase mens pekeren er i gapet", () => {
    // Under b (bunn 120), men ikke 1/3 ned i c (200 + 20 = 220). Fasen uten «a» er [b], så
    // enden er indeks 1 (a lander etter b).
    expect(computeStepTarget(twoPhase, "a", 150)).toEqual({ phase: "Forberedelser", index: 1 });
  });

  it("flytter til neste fase når pekeren passerer 1/3 ned i det første feltet der", () => {
    expect(computeStepTarget(twoPhase, "a", 220)).toEqual({ phase: "Tilbereding", index: 1 });
  });

  it("flytter oppover til forrige fase", () => {
    // Drar c opp forbi b (bunn 120, terskel 100).
    expect(computeStepTarget(twoPhase, "c", 99)).toEqual({ phase: "Forberedelser", index: 1 });
  });
});

describe("buildStepArrangement", () => {
  const snapshot = {
    Forberedelser: [{ id: "a" }, { id: "b" }, { id: "c" }],
    Tilbereding: [{ id: "d" }],
    Servering: [] as { id: string }[],
  };

  it("flytter et steg innen fasen uten å mutere øyeblikksbildet", () => {
    const next = buildStepArrangement(snapshot, PHASES, "a", { phase: "Forberedelser", index: 2 });
    expect(next.Forberedelser!.map((s) => s.id)).toEqual(["b", "c", "a"]);
    // Øyeblikksbildet er urørt.
    expect(snapshot.Forberedelser.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("flytter et steg til en annen fase", () => {
    const next = buildStepArrangement(snapshot, PHASES, "c", { phase: "Tilbereding", index: 0 });
    expect(next.Forberedelser!.map((s) => s.id)).toEqual(["a", "b"]);
    expect(next.Tilbereding!.map((s) => s.id)).toEqual(["c", "d"]);
  });

  it("flytter et steg til en tom fase", () => {
    const next = buildStepArrangement(snapshot, PHASES, "d", { phase: "Servering", index: 0 });
    expect(next.Tilbereding!.map((s) => s.id)).toEqual([]);
    expect(next.Servering!.map((s) => s.id)).toEqual(["d"]);
  });
});

describe("arrangementsEqual", () => {
  it("kjenner igjen lik og ulik rekkefølge", () => {
    const base = { Forberedelser: [{ id: "a" }, { id: "b" }], Tilbereding: [], Servering: [] };
    const same = { Forberedelser: [{ id: "a" }, { id: "b" }], Tilbereding: [], Servering: [] };
    const swapped = { Forberedelser: [{ id: "b" }, { id: "a" }], Tilbereding: [], Servering: [] };
    expect(arrangementsEqual(base, same, PHASES)).toBe(true);
    expect(arrangementsEqual(base, swapped, PHASES)).toBe(false);
  });
});

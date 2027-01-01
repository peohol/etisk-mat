import { describe, expect, it } from "vitest";
import { RecipeStep, type StepKind } from "@etisk-mat/domain";
import { firstUndone, nextStepAdvice, visitTo } from "./stepOrder";
import type { CookingTimer } from "./timers";

const NOW = Date.parse("2027-01-01T17:00:00Z");
const step = (
  order: number,
  kind: StepKind,
  dependsOn: string[],
  { unattended = false, flexible = false } = {},
) =>
  RecipeStep.parse({
    id: `s${order}`,
    order,
    kind,
    text: `Steg ${order}.`,
    dependsOn,
    flow: { activeMinutes: { low: 1, high: 4 }, unattended, flexible },
  });
/** Kikertene koker, løken hakkes, kikertene renner av, og risen måles opp. */
const STEPS = [
  RecipeStep.parse({ id: "s0", order: 0, kind: "gather_equipment", text: "Finn frem." }),
  step(1, "cook", [], { unattended: true }),
  step(2, "prep", [], { flexible: true }),
  step(3, "prep", ["s1", "s2"]),
  step(4, "measure", [], { flexible: true }),
  step(5, "serve", ["s3", "s4"]),
];
const timer = (stepId: string, minutes: number, over: Partial<CookingTimer> = {}) => ({
  key: stepId,
  stepId,
  label: `Timer ${stepId}`,
  endsAt: NOW + minutes * 60_000,
  done: false,
  ...over,
});
const advise = (nextIndex: number, timers: CookingTimer[], completed: number[] = []) =>
  nextStepAdvice(STEPS, { nextIndex, completed: new Set(completed), timers, now: NOW });

describe("rådet om neste steg", () => {
  it("sier at løken kan hakkes mens kikertene koker", () => {
    expect(advise(2, [timer("s1", 40)])).toEqual({ kind: "continue" });
  });

  it("sier at neste må vente, og viser risen som kan måles opp imens", () => {
    expect(advise(3, [timer("s1", 30)])).toEqual({ kind: "wait", suggestion: 4 });
  });

  it("foreslår ikke noe under en lang bløtlegging, heller ikke når den snart er over", () => {
    expect(advise(3, [timer("s1", 30, { totalSeconds: 43_200 })])).toEqual({ kind: "wait" });
  });

  it("foreslår ikke noe som er gjort på forhånd", () => {
    expect(advise(3, [timer("s1", 30)], [1, 2, 4])).toEqual({ kind: "wait" });
  });

  it("sier hvilken timer det ventes på når flere går", () => {
    expect(advise(3, [timer("s1", 30), timer("s2", 20)])).toBeUndefined();
    const rice = STEPS.map((other) =>
      other.id === "s2" ? step(2, "cook", [], { unattended: true }) : other,
    );
    const timers = [timer("s1", 30), timer("s2", 20)];
    expect(
      nextStepAdvice(rice, { nextIndex: 3, completed: new Set(), timers, now: NOW }),
    ).toMatchObject({ kind: "wait", waitingFor: "Timer s1" });
  });

  it("venter fortsatt når timeren står på pause, men foreslår ikke noe uten å vite tiden", () => {
    expect(advise(3, [timer("s1", 30, { pausedMs: 1_800_000 })])).toEqual({ kind: "wait" });
  });

  it("er borte når timeren har ringt, når ingen går, og når oppskriften ikke har rekkefølge", () => {
    expect(advise(3, [timer("s1", 0, { done: true })])).toBeUndefined();
    expect(advise(3, [])).toBeUndefined();
    const plain = STEPS.map(({ flow: _flow, ...rest }) => rest);
    const timers = [timer("s1", 30)];
    expect(
      nextStepAdvice(plain, { nextIndex: 3, completed: new Set(), timers, now: NOW }),
    ).toBeUndefined();
  });
});

describe("turen gjennom stegene", () => {
  it("hopper over det som er gjort på forhånd", () => {
    expect(firstUndone(4, new Set([4, 5, 7]))).toBe(6);
    expect(firstUndone(3, new Set([4]))).toBe(3);
  });

  it("finner tilbake til samme plass etter flere steg på rad", () => {
    const first = visitTo(4, 2, null, true);
    expect(first).toEqual({ from: 2, suggested: true });
    expect(visitTo(1, 4, first, false)).toEqual({ from: 2, suggested: false });
    expect(visitTo(2, 4, first, false)).toBeNull();
    expect(visitTo(2, 2, null, false)).toBeNull();
  });
});

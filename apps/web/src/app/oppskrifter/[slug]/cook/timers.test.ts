import { describe, expect, it } from "vitest";
import {
  byEnd,
  enteredSeconds,
  formatClock,
  hasNewlyFinished,
  parseTimers,
  secondsLeft,
  withFinished,
  type CookingTimer,
} from "./timers";

const NOW = Date.parse("2026-12-31T17:00:00Z");
const timer = (key: string, minutes: number, over: Partial<CookingTimer> = {}): CookingTimer => ({
  key,
  stepId: `steg-${key}`,
  label: key,
  endsAt: NOW + minutes * 60_000,
  done: false,
  ...over,
});

describe("timerne i matlagingsmodusen", () => {
  it("lar ris og gryte gå samtidig, og merker bare den som er ferdig", () => {
    const timers = [timer("ris", 20), timer("gryte", 10)];
    expect(byEnd(timers).map(({ key }) => key)).toEqual(["gryte", "ris"]);
    expect(withFinished(timers, NOW)).toBe(timers);
    const later = NOW + 12 * 60_000;
    expect(withFinished(timers, later).map(({ done }) => done)).toEqual([false, true]);
    expect(secondsLeft(timers[0]!, later)).toBe(8 * 60);
    expect(secondsLeft(timers[1]!, later)).toBe(0);
  });

  it("sier fra i alle faner som så timeren gå, men bare én gang", () => {
    const running = [timer("ris", 1)];
    const done = [timer("ris", 1, { done: true })];
    expect(hasNewlyFinished(running, done)).toBe(true);
    expect(hasNewlyFinished(done, done)).toBe(false);
    expect(hasNewlyFinished([], done)).toBe(false);
    expect(hasNewlyFinished(running, [])).toBe(false);
  });

  it("husker timerne når siden lastes på nytt, men ikke dem fra i går", () => {
    const saved = [timer("ris", 20), timer("ferdig", -5, { done: true }), timer("i går", -1500)];
    expect(parseTimers(JSON.stringify(saved), NOW)).toEqual(saved.slice(0, 2));
  });

  it("tåler ugyldig lagring", () => {
    for (const raw of [null, "", "{", "{}", "[null, 3, {}]"])
      expect(parseTimers(raw, NOW)).toEqual([]);
  });

  it("leser minuttene kokken skriver, og avviser det som ikke er en tid", () => {
    expect(enteredSeconds("18")).toBe(1080);
    expect(enteredSeconds("2,5")).toBe(150);
    for (const text of ["", " ", "0", "-3", "x", "5000"])
      expect(enteredSeconds(text)).toBeUndefined();
  });

  it("viser klokken", () => {
    expect(formatClock(1080)).toBe("18:00");
    expect(formatClock(65)).toBe("1:05");
  });
});

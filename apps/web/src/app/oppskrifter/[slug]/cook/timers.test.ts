import { describe, expect, it } from "vitest";
import {
  adjust,
  byEnd,
  canShorten,
  enteredSeconds,
  finishedText,
  formatClock,
  nextRinging,
  parseTimers,
  secondsLeft,
  togglePause,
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

  it("står stille på pause og fortsetter med tiden som var igjen", () => {
    const paused = togglePause(timer("ris", 20), NOW + 5 * 60_000);
    const later = NOW + 60 * 60_000;
    expect(secondsLeft(paused, later)).toBe(15 * 60);
    expect(withFinished([paused], later)[0]!.done).toBe(false);
    const resumed = togglePause(paused, later);
    expect(resumed).toEqual(timer("ris", 75));
  });

  it("flytter ikke en timer som settes på pause", () => {
    const timers = [timer("gryte", 10), togglePause(timer("ris", 1), NOW)];
    expect(byEnd(timers).map(({ key }) => key)).toEqual(["ris", "gryte"]);
  });

  it("legger til og trekker fra tid, også på pause", () => {
    expect(adjust(timer("ris", 10), 300, NOW)).toEqual(timer("ris", 15));
    expect(adjust(timer("ris", 10), -60, NOW)).toEqual(timer("ris", 9));
    expect(adjust(timer("ris", 10, { totalSeconds: 1200 }), 300, NOW).totalSeconds).toBe(1500);
    const paused = adjust(togglePause(timer("ris", 10), NOW), 60, NOW + 5 * 60_000);
    expect(secondsLeft(paused, NOW + 30 * 60_000)).toBe(11 * 60);
  });

  it("trekker aldri fra så mye at timeren ringer av det", () => {
    const short = timer("ris", 1);
    expect(canShorten(short, 60, NOW)).toBe(false);
    expect(adjust(short, -60, NOW)).toBe(short);
    expect(canShorten(timer("ris", 2), 60, NOW)).toBe(true);
  });

  it("lar en ferdig timer gå videre med tiden som legges til", () => {
    const finished = timer("ris", -3, { done: true });
    expect(adjust(finished, 300, NOW)).toEqual(timer("ris", 5));
    expect(adjust(finished, -60, NOW)).toBe(finished);
  });

  it("sier hvor lenge siden en timer ble ferdig", () => {
    expect(finishedText(timer("ris", -0.5, { done: true }), NOW)).toBe("Ferdig!");
    expect(finishedText(timer("ris", -7.5, { done: true }), NOW)).toBe("Ferdig for 7 min siden");
  });

  it("ringer i alle faner som så timeren gå, til kokken svarer", () => {
    const running = [timer("ris", 1)];
    const done = [timer("ris", 1, { done: true })];
    const ringing = nextRinging(null, running, done, NOW);
    expect(ringing).toEqual({ since: NOW, keys: ["ris"] });
    // Det samme varselet fortsetter når noe annet endres.
    expect(nextRinging(ringing, done, [...done, timer("gryte", 5)], NOW + 1000)).toBe(ringing);
    expect(nextRinging(ringing, done, running, NOW)).toBeNull();
    expect(nextRinging(ringing, done, [], NOW)).toBeNull();
    expect(nextRinging(null, [], done, NOW)).toBeNull();
    expect(nextRinging(null, done, done, NOW)).toBeNull();
  });

  it("stopper når den nye er besvart, selv om en gammel som har ringt ut, fortsatt står der", () => {
    const old = timer("ris", -10, { done: true });
    const finished = [old, timer("gryte", 0, { done: true })];
    const ringing = nextRinging(null, [old, timer("gryte", 0)], finished, NOW);
    expect(ringing?.keys).toEqual(["gryte"]);
    expect(nextRinging(ringing, finished, [old], NOW)).toBeNull();
  });

  it("ringer til begge er besvart når to blir ferdige etter hverandre", () => {
    const [rice, pot] = [timer("ris", 0, { done: true }), timer("gryte", 0, { done: true })];
    const first = { since: NOW - 5000, keys: ["ris"] };
    const both = nextRinging(first, [rice, timer("gryte", 0)], [rice, pot], NOW);
    expect(both).toEqual({ since: NOW, keys: ["ris", "gryte"] });
    expect(nextRinging(both, [rice, pot], [rice], NOW)).toBe(both);
  });

  it("husker timerne når siden lastes på nytt, men ikke dem fra i går", () => {
    const saved = [timer("ris", 20), timer("ferdig", -5, { done: true }), timer("i går", -1500)];
    expect(parseTimers(JSON.stringify(saved), NOW)).toEqual(saved.slice(0, 2));
    const paused = [togglePause(timer("ris", 20, { totalSeconds: 1800 }), NOW)];
    expect(parseTimers(JSON.stringify(paused), NOW)).toEqual(paused);
    // En pause på fem timer, så lenge etter at den ellers ville vært ferdig.
    expect(parseTimers(JSON.stringify(paused), NOW + 5 * 3_600_000)).toEqual(paused);
    expect(parseTimers(JSON.stringify(paused), NOW + 30 * 3_600_000)).toEqual([]);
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
    expect(formatClock(43_200)).toBe("12:00:00");
  });
});

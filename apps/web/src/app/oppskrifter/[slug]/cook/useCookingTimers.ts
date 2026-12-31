"use client";

import { useCallback, useEffect, useState } from "react";
import { parseTimers, withFinished, type CookingTimer } from "./timers";

/** Kort pip når en timer er ferdig (best-effort; feiler stille uten lyd-API). */
function beep(): void {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
    osc.onended = () => ctx.close();
  } catch {
    // Ingen lyd tilgjengelig – stille degradering.
  }
}

/** Timerne for én oppskrift, lagret i nettleseren så de overlever at siden lastes på nytt. */
export function useCookingTimers(storageKey: string) {
  const [timers, setTimers] = useState<readonly CookingTimer[] | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(storageKey);
    } catch {
      // Ignorer utilgjengelig lagring.
    }
    setNow(Date.now());
    setTimers(parseTimers(raw, Date.now()));
  }, [storageKey]);

  // Den samme oppskriften kan være åpen i flere faner. De deler timerne, så ingen fane overskriver en annens.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      setNow(Date.now());
      setTimers(parseTimers(event.newValue, Date.now()));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  useEffect(() => {
    if (timers === null) return;
    try {
      if (timers.length === 0) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify(timers));
    } catch {
      // Ignorer.
    }
  }, [timers, storageKey]);

  const isRunning = timers?.some((timer) => !timer.done) ?? false;
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    if (timers === null) return;
    const next = withFinished(timers, now);
    if (next === timers) return;
    setTimers(next);
    beep();
  }, [now, timers]);

  const start = useCallback((stepId: string, label: string, seconds: number) => {
    const startedAt = Date.now();
    setNow(startedAt);
    setTimers((previous) => [
      // Et steg har én timer. En ny start erstatter den som er ferdig.
      ...(previous ?? []).filter((timer) => timer.stepId !== stepId),
      {
        key: `${stepId}-${startedAt}`,
        stepId,
        label,
        endsAt: startedAt + seconds * 1000,
        done: false,
      },
    ]);
  }, []);
  const dismiss = useCallback(
    (key: string) => setTimers((previous) => (previous ?? []).filter((timer) => timer.key !== key)),
    [],
  );
  /** De som går, får gå videre: maten står fortsatt på komfyren. */
  const dismissFinished = useCallback(
    () => setTimers((previous) => (previous ?? []).filter((timer) => !timer.done)),
    [],
  );

  return { timers: timers ?? [], now, isRunning, start, dismiss, dismissFinished };
}

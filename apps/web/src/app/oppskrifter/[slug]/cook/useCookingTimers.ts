"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hasNewlyFinished, parseTimers, withFinished, type CookingTimer } from "./timers";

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

/**
 * Timerne for én oppskrift, lagret i nettleseren så de overlever at siden lastes på nytt. Oppskriften kan være åpen i
 * flere faner. Lagringen er fasiten: hver endring gjøres på det som ligger der nå, og en fane skriver aldri det den bare
 * har fått vite. Da kan ikke en fane som har sovet, legge en gammel liste over en nyere.
 */
export function useCookingTimers(storageKey: string) {
  const [timers, setTimers] = useState<readonly CookingTimer[] | null>(null);
  const [now, setNow] = useState(0);
  /** Timerne når nettleseren ikke kan lagre. */
  const unsaved = useRef<readonly CookingTimer[] | null>(null);

  const read = useCallback((): readonly CookingTimer[] => {
    if (unsaved.current) return unsaved.current;
    try {
      return parseTimers(window.localStorage.getItem(storageKey), Date.now());
    } catch {
      return [];
    }
  }, [storageKey]);

  const update = useCallback(
    (change: (current: readonly CookingTimer[]) => readonly CookingTimer[]) => {
      const current = read();
      const next = change(current);
      if (next !== current) {
        try {
          if (next.length === 0) window.localStorage.removeItem(storageKey);
          else window.localStorage.setItem(storageKey, JSON.stringify(next));
          unsaved.current = null;
        } catch {
          unsaved.current = next;
        }
      }
      setNow(Date.now());
      setTimers(next);
    },
    [read, storageKey],
  );

  useEffect(() => {
    const show = () => {
      setNow(Date.now());
      setTimers(read());
    };
    show();
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) show();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [read, storageKey]);

  const isRunning = timers?.some((timer) => !timer.done) ?? false;
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    if (timers !== null && withFinished(timers, now) !== timers)
      update((current) => withFinished(current, Date.now()));
  }, [now, timers, update]);

  // Hver fane piper selv: lyden kan være sperret i en fane kokken ikke har åpen.
  const heard = useRef<readonly CookingTimer[]>([]);
  useEffect(() => {
    if (timers === null) return;
    if (hasNewlyFinished(heard.current, timers)) beep();
    heard.current = timers;
  }, [timers]);

  const start = useCallback(
    (stepId: string, label: string, seconds: number) => {
      const startedAt = Date.now();
      update((current) => [
        // Et steg har én timer. En ny start erstatter den som er ferdig.
        ...current.filter((timer) => timer.stepId !== stepId),
        {
          key: `${stepId}-${startedAt}`,
          stepId,
          label,
          endsAt: startedAt + seconds * 1000,
          done: false,
        },
      ]);
    },
    [update],
  );
  const dismiss = useCallback(
    (key: string) => update((current) => current.filter((timer) => timer.key !== key)),
    [update],
  );
  /** De som går, får gå videre: maten står fortsatt på komfyren. */
  const dismissFinished = useCallback(
    () => update((current) => current.filter((timer) => !timer.done)),
    [update],
  );

  return { timers: timers ?? [], now, isRunning, start, dismiss, dismissFinished };
}

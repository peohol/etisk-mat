"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ring, stopRinging, unlockAlarm } from "./alarm";
import {
  adjust,
  isPaused,
  nextRinging,
  parseTimers,
  togglePause,
  withFinished,
  type CookingTimer,
  type Ringing,
} from "./timers";

/** Så lenge ringer en ferdig timer, og så ofte, til kokken svarer. */
const RING_FOR_MS = 60_000;
const RING_EVERY_MS = 4_000;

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
    // En telefon som har sovet, viser riktig tid med en gang, ikke først ved neste sekund.
    const onVisible = () => {
      if (document.visibilityState === "visible") show();
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [read, storageKey]);

  const isRunning = timers?.some((timer) => !timer.done && !isPaused(timer)) ?? false;
  // Klokken går også for en ferdig timer, som viser hvor lenge siden det er.
  const hasTimers = timers !== null && timers.length > 0;
  useEffect(() => {
    if (!hasTimers) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasTimers]);

  useEffect(() => {
    if (timers !== null && withFinished(timers, now) !== timers)
      update((current) => withFinished(current, Date.now()));
  }, [now, timers, update]);

  // Hver fane ringer selv: lyden kan være sperret i en fane kokken ikke har åpen.
  const heard = useRef<readonly CookingTimer[]>([]);
  const [ringing, setRinging] = useState<Ringing | null>(null);
  useEffect(() => {
    if (timers === null) return;
    const before = heard.current;
    heard.current = timers;
    setRinging((current) => nextRinging(current, before, timers, Date.now()));
  }, [timers]);
  useEffect(() => {
    if (ringing === null) return;
    ring();
    const id = window.setInterval(() => {
      if (Date.now() - ringing.since < RING_FOR_MS) ring();
      else setRinging(null);
    }, RING_EVERY_MS);
    return () => {
      window.clearInterval(id);
      stopRinging();
    };
  }, [ringing]);

  // Lastes siden på nytt mens en timer går, er lyden sperret til kokken trykker på noe.
  useEffect(() => {
    if (!hasTimers) return;
    // Nettleseren regner først et trykk som en handling når fingeren løftes. `click` dekker tastaturet.
    const gestures = ["pointerup", "click"];
    gestures.forEach((gesture) => window.addEventListener(gesture, unlockAlarm));
    return () => gestures.forEach((gesture) => window.removeEventListener(gesture, unlockAlarm));
  }, [hasTimers]);

  // Synlig også når kokken er i en annen fane.
  const finishedLabel = timers?.find(({ done }) => done)?.label;
  useEffect(() => {
    if (finishedLabel === undefined) return;
    const title = document.title;
    const notice = `Ferdig: ${finishedLabel}`;
    document.title = notice;
    return () => {
      // Har kokken gått til en annen side, har den satt sin egen tittel.
      if (document.title === notice) document.title = title;
    };
  }, [finishedLabel]);

  const start = useCallback(
    (stepId: string, label: string, seconds: number) => {
      const startedAt = Date.now();
      unlockAlarm();
      update((current) => [
        // Et steg har én timer. En ny start erstatter den som er ferdig.
        ...current.filter((timer) => timer.stepId !== stepId),
        {
          key: `${stepId}-${startedAt}`,
          stepId,
          label,
          endsAt: startedAt + seconds * 1000,
          totalSeconds: seconds,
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
  const change = useCallback(
    (key: string, next: (timer: CookingTimer, now: number) => CookingTimer) =>
      update((current) =>
        current.map((timer) => (timer.key === key ? next(timer, Date.now()) : timer)),
      ),
    [update],
  );
  const pause = useCallback((key: string) => change(key, togglePause), [change]);
  const addSeconds = useCallback(
    (key: string, seconds: number) => change(key, (timer, at) => adjust(timer, seconds, at)),
    [change],
  );
  /** De som går, får gå videre: maten står fortsatt på komfyren. */
  const dismissFinished = useCallback(
    () => update((current) => current.filter((timer) => !timer.done)),
    [update],
  );

  return {
    timers: timers ?? [],
    now,
    isRunning,
    start,
    pause,
    addSeconds,
    dismiss,
    dismissFinished,
  };
}

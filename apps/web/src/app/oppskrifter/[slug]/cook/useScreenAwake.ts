import { useEffect } from "react";

type Lock = { release: () => Promise<void> };
type WithWakeLock = Navigator & { wakeLock?: { request: (type: "screen") => Promise<Lock> } };

/**
 * Holder skjermen våken så lenge `active` er sann, der nettleseren kan. Den slipper låsen når kokken bytter app eller låser
 * telefonen, så den hentes på nytt hver gang siden vises igjen.
 */
export function useScreenAwake(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let lock: Promise<Lock> | undefined;
    const release = () => {
      // Venter på låsen, så den slippes også når svaret kommer etter at den ikke trengs.
      void lock?.then((sentinel) => sentinel.release()).catch(() => undefined);
      lock = undefined;
    };
    const keep = () => {
      if (document.visibilityState !== "visible") return;
      release();
      lock = (navigator as WithWakeLock).wakeLock?.request("screen");
      lock?.catch(() => undefined);
    };
    keep();
    document.addEventListener("visibilitychange", keep);
    return () => {
      document.removeEventListener("visibilitychange", keep);
      release();
    };
  }, [active]);
}

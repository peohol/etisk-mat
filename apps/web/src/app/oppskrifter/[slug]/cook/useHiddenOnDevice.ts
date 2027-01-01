"use client";

import { useCallback, useEffect, useState } from "react";
import { deviceStorage } from "@/lib/preferences/local";

/**
 * Om en del av matlagingsmodusen er skjult. Valget huskes på enheten og gjelder alle oppskrifter, så det gjøres bare
 * én gang. `showOnce` viser delen uten å endre det brukeren har valgt.
 */
export function useHiddenOnDevice(key: string) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => setHidden(deviceStorage.get(key) === "1"), [key]);

  const toggle = useCallback(() => {
    deviceStorage.set(key, hidden ? "0" : "1");
    setHidden(!hidden);
  }, [key, hidden]);
  const showOnce = useCallback(() => setHidden(false), []);

  return { hidden, toggle, showOnce };
}

"use client";

import { useEffect, useRef, useState } from "react";
import { hold } from "./engine/tiles";
import type { Mode } from "./palette";
import { isToday, type Setup } from "./presets";
import { buildSkin, MAX_DENSITY, type Skin } from "./skin";

/** Skjermens piksler per CSS-piksel. Følger med når siden zoomes eller flyttes til en annen skjerm. */
export function useDensity(): number {
  const [density, setDensity] = useState(1);
  useEffect(() => {
    let query: MediaQueryList;
    const update = () => {
      query?.removeEventListener("change", update);
      setDensity(Math.min(MAX_DENSITY, Math.max(1, window.devicePixelRatio)));
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener("change", update);
    };
    update();
    return () => query.removeEventListener("change", update);
  }, []);
  return density;
}

/** `ready` er nei til materialene er regnet ut første gang. `skin` er null for appen slik den er i dag. */
export interface SkinState {
  ready: boolean;
  skin: Skin | null;
  /** Nettleseren klarte ikke å lage teksturene. */
  failed?: boolean;
}

/**
 * Regner ut stilen for et oppsett. Drar man i en bryter, hoppes mellomverdiene over, så resultatet følger hånden og ikke
 * henger etter.
 */
export function useSkin(
  setup: Setup,
  mode: Mode,
  textures: boolean,
  density: number,
  /** Nei gjør at ingenting regnes ut ennå, for prøver som ikke er kommet til syne. */
  wantedNow = true,
): SkinState {
  const [state, setState] = useState<SkinState>({ ready: false, skin: null });
  const { config } = setup;
  const today = isToday(setup);
  const wanted = useRef<(() => Promise<Skin>) | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!wantedNow) return;
    if (today) {
      wanted.current = null;
      setState({ ready: true, skin: null });
      return;
    }
    wanted.current = () => buildSkin(config, { mode, textures, density });
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      while (wanted.current) {
        const job = wanted.current;
        const skin = await job().catch(() => null);
        if (!mounted.current) break;
        // Er det kommet et nyere ønske imens, vises dette bare hvis det fortsatt er et materiale som skal vises.
        if (wanted.current !== null) {
          setState((before) =>
            skin ? { ready: true, skin } : { ...before, ready: true, failed: true },
          );
        }
        if (wanted.current === job) wanted.current = null;
      }
      busy.current = false;
    })();
  }, [today, config, mode, textures, density, wantedNow]);
  const { skin } = state;
  useEffect(() => (skin ? hold(skin.urls) : undefined), [skin]);
  return state;
}

/** Ja når elementet er kommet i nærheten av det man ser, og for alltid etterpå. */
export function useSeen() {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!element || seen) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setSeen(true);
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, seen]);
  return [ref, seen] as const;
}

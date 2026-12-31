"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { BreathingLogo } from "./BreathingLogo";

/* Lasteindikator: en animert, hvit versjon av logoen i en pustende, frostet sirkel, midtstilt på
 * siden og foran alt annet innhold (se `BreathingLogo`). Den dukker opp i to tilfeller:
 *   1. En sidenavigasjon starter (klikk på en intern lenke, eller programmatisk via
 *      `startNavigationLoading`), og forsvinner når den nye siden faktisk har lastet.
 *   2. En knapp setter i gang en handling som tar litt tid uten å bytte side (lagring, sending til
 *      databasen, igangsetting av en jobb) – da vises SAMME indikator som umiddelbar tilbakemelding
 *      på at klikket er registrert og at systemet jobber, og skjules når handlingen er ferdig. Bruk
 *      `useActionLoading`, `withActionLoading`, `startActionLoading` eller `<FormBusyIndicator>`. */

const NAV_START_EVENT = "etiskmat:navigation-start";
const BUSY_START_EVENT = "etiskmat:busy-start";
const BUSY_END_EVENT = "etiskmat:busy-end";
const ACTION_DONE_EVENT = "etiskmat:action-done";
const SHOW_DELAY_MS = 120; // liten forsinkelse så umiddelbar (cachet) respons ikke gir blink
const SAFETY_MS = 6000; // nødbrems: la aldri nav-indikatoren henge ved en mislykket navigasjon
const ACTION_SAFETY_MS = 30000; // romslig nødbrems for en handling der `stop` aldri blir kalt
const LOADER_SIZE = 180; // figurens boksstørrelse i px

/**
 * Be lasteindikatoren om å vises. Brukes av navigasjon som ikke skjer via en `<a>` – f.eks.
 * søkefeltet, som navigerer programmatisk med `router.push`.
 */
export function startNavigationLoading(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NAV_START_EVENT));
  }
}

/**
 * Vis lasteindikatoren mens en handling pågår (lagring, sending til databasen, igangsetting av en
 * jobb) – samme indikator som ved sidebytte, som umiddelbar tilbakemelding på at knappeklikket er
 * registrert. Returnerer en funksjon som skjuler den igjen; kall den når handlingen er ferdig (helst
 * i en `finally`). Foretrekk `withActionLoading`/`useActionLoading` som rydder opp for deg.
 *
 * Ref-tellt: flere samtidige handlinger holder indikatoren synlig til den siste er ferdig. Stopp-
 * funksjonen er idempotent, så et dobbeltkall teller kun én gang.
 *
 * `safetyMs` overstyrer nødbremsen for handlinger som lovlig kan ta lengre tid enn standardgrensen
 * (f.eks. en server-handling på en rute med høy `maxDuration`). Sett den komfortabelt over
 * handlingens maksimale varighet, ellers slukner indikatoren mens handlingen fortsatt pågår.
 */
export function startActionLoading(safetyMs: number = ACTION_SAFETY_MS): () => void {
  if (typeof window === "undefined") return () => {};
  window.dispatchEvent(new Event(BUSY_START_EVENT));
  // Idempotent avslutning: tell ned nøyaktig én gang, uansett hvor mange ganger den kalles.
  let stopped = false;
  const end = () => {
    if (stopped) return;
    stopped = true;
    window.dispatchEvent(new Event(BUSY_END_EVENT));
  };
  // Nødbrems: skulle en kaller glemme å kalle stop (eller et løfte aldri fullføre), skjul likevel
  // indikatoren etter en romslig grense i stedet for å la den henge.
  const safety = window.setTimeout(end, safetyMs);
  return () => {
    window.clearTimeout(safety);
    end();
    window.dispatchEvent(new Event(ACTION_DONE_EVENT));
  };
}

/**
 * Sier fra hver gang en handling med lasteindikator er ferdig, også når nødbremsen alt har skjult
 * indikatoren. Returnerer avmeldingen.
 */
export function onActionDone(listener: () => void): () => void {
  window.addEventListener(ACTION_DONE_EVENT, listener);
  return () => window.removeEventListener(ACTION_DONE_EVENT, listener);
}

/**
 * Kjør en asynkron handling og vis lasteindikatoren så lenge den pågår. Rydder alltid opp – også om
 * handlingen kaster.
 */
export async function withActionLoading<T>(action: () => Promise<T>): Promise<T> {
  const stop = startActionLoading();
  try {
    return await action();
  } finally {
    stop();
  }
}

/**
 * Vis lasteindikatoren så lenge `active` er sann. Praktisk for knapper som allerede har en
 * «pågår»-tilstand (`useTransition`s `isPending`, `useFormStatus`s `pending`, en egen lagrings-flagg).
 * Rydder opp når `active` blir usann eller komponenten demonteres.
 *
 * `safetyMs` overstyrer nødbremsen for handlinger som lovlig kan ta lengre tid enn standardgrensen
 * (se `startActionLoading`). Endring underveis nullstiller effekten (ny nødbrems), som er greit siden
 * `active` sjelden endres i praksis.
 */
export function useActionLoading(active: boolean, safetyMs?: number): void {
  useEffect(() => {
    if (!active) return;
    return startActionLoading(safetyMs);
  }, [active, safetyMs]);
}

export function NavigationLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";

  // To uavhengige kilder til «hold indikatoren synlig»: en pågående sidenavigasjon (`navPending`) og
  // pågående handlinger som ikke bytter side (`busyCount`, ref-tellt). De slås sammen til én synlig
  // indikator (`visible`) med samme lille vis-forsinkelse, så alt oppfører seg konsistent.
  const [navPending, setNavPending] = useState(false);
  const [busyCount, setBusyCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const showTimer = useRef<number | null>(null);

  const wantShow = navPending || busyCount > 0;

  // Vis etter en liten forsinkelse (unngå blink ved umiddelbar/cachet respons); skjul straks.
  useEffect(() => {
    if (wantShow) {
      if (visible || showTimer.current !== null) return;
      showTimer.current = window.setTimeout(() => {
        showTimer.current = null;
        setVisible(true);
      }, SHOW_DELAY_MS);
    } else {
      if (showTimer.current !== null) {
        window.clearTimeout(showTimer.current);
        showTimer.current = null;
      }
      setVisible(false);
    }
  }, [wantShow, visible]);

  // Skjul nav-indikatoren når den nye ruta faktisk har lastet (pathname/søk er oppdatert). Kjører også
  // på første render uten synlig effekt, siden `navPending` starter usann.
  useEffect(() => {
    setNavPending(false);
  }, [pathname, search]);

  // Lyttere: interne lenkeklikk + programmatisk nav (event) → navPending; handlings-events → busyCount.
  useEffect(() => {
    const onNavStart = () => setNavPending(true);

    const onClick = (event: MouseEvent) => {
      // Bare rene venstreklikk uten modifikatorer fører til en SPA-navigasjon.
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      const anchor = target instanceof Element ? target.closest("a") : null;
      if (!anchor) return;

      const targetAttr = anchor.getAttribute("target");
      if (targetAttr && targetAttr !== "_self") return; // ny fane/vindu
      if (anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return; // ekstern lenke
      // Samme side (ev. bare endret hash): ingen ny lasting.
      if (url.pathname === window.location.pathname && url.search === window.location.search)
        return;

      setNavPending(true);
    };

    // Ref-telling for handlinger: flere samtidige (eller en handling under en navigasjon) skal ikke
    // slukke indikatoren for tidlig.
    const onBusyStart = () => setBusyCount((n) => n + 1);
    const onBusyEnd = () => setBusyCount((n) => Math.max(0, n - 1));

    document.addEventListener("click", onClick, true); // fang før Next sin egen lenkehåndtering
    window.addEventListener(NAV_START_EVENT, onNavStart);
    window.addEventListener(BUSY_START_EVENT, onBusyStart);
    window.addEventListener(BUSY_END_EVENT, onBusyEnd);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(NAV_START_EVENT, onNavStart);
      window.removeEventListener(BUSY_START_EVENT, onBusyStart);
      window.removeEventListener(BUSY_END_EVENT, onBusyEnd);
    };
  }, []);

  // Nødbrems mot en nav-indikator som blir hengende (f.eks. en navigasjon som aldri fullføres).
  // Handlinger har sin egen (romsligere) nødbrems i `startActionLoading`.
  useEffect(() => {
    if (!navPending) return;
    const id = window.setTimeout(() => setNavPending(false), SAFETY_MS);
    return () => window.clearTimeout(id);
  }, [navPending]);

  if (!visible) return null;
  return (
    <div className="em-loader" role="status" aria-live="polite" aria-label="Laster …">
      <BreathingLogo circle tone="white" fadeIn size={LOADER_SIZE} />
    </div>
  );
}

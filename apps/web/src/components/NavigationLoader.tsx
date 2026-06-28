"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { BreathingLogo } from "./BreathingLogo";

/* Lasteindikator: en animert, hvit versjon av logoen i en pustende, frostet sirkel, midtstilt på
 * siden og foran alt annet innhold (se `BreathingLogo`). Den dukker opp idet en sidenavigasjon
 * starter (klikk på en intern lenke i menyen eller ellers, samt programmatisk navigasjon via
 * `startNavigationLoading`), og forsvinner når den nye siden faktisk har lastet (URL-en er oppdatert). */

const NAV_START_EVENT = "etiskmat:navigation-start";
const SHOW_DELAY_MS = 120; // liten forsinkelse så umiddelbar (cachet) navigasjon ikke gir blink
const SAFETY_MS = 6000; // nødbrems: la aldri indikatoren henge igjen ved en mislykket navigasjon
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

export function NavigationLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";
  const [active, setActive] = useState(false);
  const showTimer = useRef<number | null>(null);

  // Skjul når den nye ruta faktisk har lastet (pathname/søk er oppdatert). Kjører også på første
  // render uten å gjøre noe synlig, siden indikatoren starter skjult.
  useEffect(() => {
    if (showTimer.current !== null) {
      clearTimeout(showTimer.current);
      showTimer.current = null;
    }
    setActive(false);
  }, [pathname, search]);

  // Vis ved navigasjonsstart: interne lenkeklikk + programmatisk navigasjon (custom event).
  useEffect(() => {
    const requestShow = () => {
      if (showTimer.current !== null) return;
      showTimer.current = window.setTimeout(() => {
        showTimer.current = null;
        setActive(true);
      }, SHOW_DELAY_MS);
    };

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

      requestShow();
    };

    document.addEventListener("click", onClick, true); // fang før Next sin egen lenkehåndtering
    window.addEventListener(NAV_START_EVENT, requestShow);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(NAV_START_EVENT, requestShow);
    };
  }, []);

  // Nødbrems mot en indikator som blir hengende (f.eks. en navigasjon som aldri fullføres).
  useEffect(() => {
    if (!active) return;
    const id = window.setTimeout(() => setActive(false), SAFETY_MS);
    return () => clearTimeout(id);
  }, [active]);

  if (!active) return null;
  return (
    <div className="em-loader" role="status" aria-live="polite" aria-label="Laster siden …">
      <BreathingLogo circle tone="white" fadeIn size={LOADER_SIZE} />
    </div>
  );
}

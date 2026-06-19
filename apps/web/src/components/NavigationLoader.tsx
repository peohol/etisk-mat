"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { buildUModule, uModuleMirror } from "@etisk-mat/ui";
import { BASE_THICKNESS, thicknessAt } from "./heartbeat";

/* Lasteindikator: en animert, hvit versjon av logoen i en sirkel, midtstilt på siden og foran
 * alt annet innhold. Den dukker opp idet en sidenavigasjon starter (klikk på en intern lenke i
 * menyen eller ellers, samt programmatisk navigasjon via `startNavigationLoading`), og forsvinner
 * når den nye siden faktisk har lastet (URL-en er oppdatert). Linjetykkelsen pulserer som et
 * hjerteslag, mens logoens bredde holdes konstant (se `heartbeat.ts` og `getBBox`-logikken under). */

const NAV_START_EVENT = "etiskmat:navigation-start";
const SHOW_DELAY_MS = 120; // liten forsinkelse så umiddelbar (cachet) navigasjon ikke gir blink
const SAFETY_MS = 6000; // nødbrems: la aldri indikatoren henge igjen ved en mislykket navigasjon
const SYMBOL_RATIO = 0.55; // symbolets (konstante) bredde som andel av sirkelens diameter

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
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;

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
  return <HeartbeatMark />;
}

/** Initialgeometrien (standardtykkelse) for én U-modul, tegnet med React. */
function UModuleElements() {
  const { paths, rects, circles } = buildUModule({ thickness: BASE_THICKNESS });
  return (
    <>
      {paths.map((d, i) => (
        <path key={`p${i}`} d={d} fillRule="evenodd" />
      ))}
      {rects.map((r, i) => (
        <rect key={`r${i}`} x={r.x} y={r.y} width={r.width} height={r.height} />
      ))}
      {circles.map((c, i) => (
        <circle key={`c${i}`} cx={c.cx} cy={c.cy} r={c.r} />
      ))}
    </>
  );
}

function HeartbeatMark() {
  const discRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const measureRef = useRef<SVGGElement>(null);
  const mirrorRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const disc = discRef.current;
    const svg = svgRef.current;
    const measure = measureRef.current;
    const mirror = mirrorRef.current;
    if (!disc || !svg || !measure || !mirror) return;

    // De to U-modulene har identisk lokal geometri; bare den andre er punktspeilet. Elementene
    // ligger i dokumentrekkefølge (modul 1, så modul 2), så vi oppdaterer dem parvis.
    const paths = measure.querySelectorAll("path");
    const rects = measure.querySelectorAll("rect");
    const circles = measure.querySelectorAll("circle");
    const pathHalf = paths.length / 2;
    const rectHalf = rects.length / 2;
    const circleHalf = circles.length / 2;

    // Bredden låses: regnes ut én gang fra sirkelens diameter og endres ikke med tykkelsen.
    const symbolWidth = Math.max(1, Math.round(disc.clientWidth * SYMBOL_RATIO));

    const apply = (thickness: number) => {
      const geom = buildUModule({ thickness });
      geom.paths.forEach((d, i) => {
        paths[i]?.setAttribute("d", d);
        paths[i + pathHalf]?.setAttribute("d", d);
      });
      geom.rects.forEach((r, i) => {
        for (const node of [rects[i], rects[i + rectHalf]]) {
          if (!node) continue;
          node.setAttribute("x", String(r.x));
          node.setAttribute("y", String(r.y));
          node.setAttribute("width", String(r.width));
          node.setAttribute("height", String(r.height));
        }
      });
      geom.circles.forEach((c, i) => {
        for (const node of [circles[i], circles[i + circleHalf]]) {
          if (!node) continue;
          node.setAttribute("cx", String(c.cx));
          node.setAttribute("cy", String(c.cy));
          node.setAttribute("r", String(c.r));
        }
      });
      mirror.setAttribute("transform", uModuleMirror({ thickness }));

      // Hold bredden konstant; høyden følger av symbolets proporsjon ved denne tykkelsen.
      // (Symbolet er punktsymmetrisk, så den tette rammen vokser symmetrisk og forblir midtstilt.)
      // getBBox pakkes inn defensivt: en sjelden feil her skal aldri stoppe pulsen.
      let box: DOMRect | null = null;
      try {
        box = measure.getBBox();
      } catch {
        box = null;
      }
      if (box && box.width > 0 && box.height > 0) {
        svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`);
        svg.setAttribute("width", String(symbolWidth));
        svg.setAttribute("height", ((symbolWidth * box.height) / box.width).toFixed(2));
      }
    };

    // Pulsen er indikatorens kjernefunksjon (den viser at noe lastes), så den kjører også når
    // brukeren har «redusert bevegelse» på. Den gjentatte inngangs-fade-en er derimot slått av i
    // CSS under prefers-reduced-motion.
    let frame = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      if (start === null) start = now; // latch baselinen på første frame (tåler now === 0)
      apply(thicknessAt(now - start));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="em-loader" role="status" aria-live="polite" aria-label="Laster siden …">
      <div className="em-loader__disc" ref={discRef}>
        <svg
          ref={svgRef}
          className="em-loader__mark"
          width={75}
          height={48.8}
          viewBox="-47.97 -132.07 732.33 476.27"
          fill="currentColor"
          aria-hidden="true"
        >
          <g ref={measureRef}>
            <g transform="rotate(-45)">
              <UModuleElements />
              <g ref={mirrorRef} transform={uModuleMirror({ thickness: BASE_THICKNESS })}>
                <UModuleElements />
              </g>
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

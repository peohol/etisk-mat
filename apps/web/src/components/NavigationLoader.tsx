"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { BRAND_MARK_DEFAULTS, buildUModule, uModuleMirror } from "@etisk-mat/ui";
import {
  type CircleAnchorNoise,
  createCircleMotion,
  createOrganicMotion,
  type LogoParams,
} from "./organic-noise";

/* Lasteindikator: en animert, hvit versjon av logoen i en sirkel, midtstilt på siden og foran
 * alt annet innhold. Den dukker opp idet en sidenavigasjon starter (klikk på en intern lenke i
 * menyen eller ellers, samt programmatisk navigasjon via `startNavigationLoading`), og forsvinner
 * når den nye siden faktisk har lastet (URL-en er oppdatert). Logoens form (linjetykkelse,
 * rektangellengde, svingdiameter) og overordnede størrelse beveger seg organisk og uavhengig via
 * myk gaussisk støy (se `organic-noise.ts`); symbolet holdes sentrert og innenfor sirkelen via
 * getBBox-logikken under. */

const NAV_START_EVENT = "etiskmat:navigation-start";
const SHOW_DELAY_MS = 120; // liten forsinkelse så umiddelbar (cachet) navigasjon ikke gir blink
const SAFETY_MS = 6000; // nødbrems: la aldri indikatoren henge igjen ved en mislykket navigasjon
const SYMBOL_RATIO = 0.42; // symbolets basestørrelse (ved skala 1.0) som andel av sirkelens diameter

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
  return <OrganicMark />;
}

/** Initialgeometrien (standardverdiene) for én U-modul, tegnet med React. */
function UModuleElements() {
  const { paths, rects, circles } = buildUModule({ thickness: BRAND_MARK_DEFAULTS.thickness });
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

// Kubisk bézier-approksimasjon av en sirkel: kontrollhåndtakets lengde = k · radius.
const BEZIER_CIRCLE_K = (4 / 3) * (Math.SQRT2 - 1); // ≈ 0,5523

/**
 * Bygger en lukket sirkel (i px) av fire kubiske bézier-segmenter, med støy på hvert ankers
 * posisjon og på kontrollhåndtakenes lengde og rotasjon – så sirkelen puster og flyter.
 */
function buildCirclePath(cx: number, cy: number, r: number, noise: CircleAnchorNoise[]): string {
  const round = (v: number) => v.toFixed(2);
  const anchors = noise.map((n, i) => {
    const theta = (i * Math.PI) / 2; // fire ankre: høyre, bunn, venstre, topp
    const ax = cx + r * Math.cos(theta) + n.dx * r;
    const ay = cy + r * Math.sin(theta) + n.dy * r;
    const tangent = theta + Math.PI / 2 + n.rot; // tangentretning + rotasjonsstøy
    const h = BEZIER_CIRCLE_K * r * n.lenScale;
    const hx = Math.cos(tangent) * h;
    const hy = Math.sin(tangent) * h;
    return { ax, ay, outX: ax + hx, outY: ay + hy, inX: ax - hx, inY: ay - hy };
  });

  const first = anchors[0];
  if (!first) return "";
  let d = `M ${round(first.ax)} ${round(first.ay)}`;
  for (let i = 0; i < anchors.length; i++) {
    const cur = anchors[i];
    const next = anchors[(i + 1) % anchors.length];
    if (!cur || !next) continue;
    d += ` C ${round(cur.outX)} ${round(cur.outY)} ${round(next.inX)} ${round(next.inY)} ${round(next.ax)} ${round(next.ay)}`;
  }
  return `${d} Z`;
}

function OrganicMark() {
  const frostRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const measureRef = useRef<SVGGElement>(null);
  const mirrorRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const frost = frostRef.current;
    const disc = discRef.current;
    const svg = svgRef.current;
    const measure = measureRef.current;
    const mirror = mirrorRef.current;
    if (!frost || !disc || !svg || !measure || !mirror) return;

    // De to U-modulene har identisk lokal geometri; bare den andre er punktspeilet. Elementene
    // ligger i dokumentrekkefølge (modul 1, så modul 2), så vi oppdaterer dem parvis.
    const paths = measure.querySelectorAll("path");
    const rects = measure.querySelectorAll("rect");
    const circles = measure.querySelectorAll("circle");
    const pathHalf = paths.length / 2;
    const rectHalf = rects.length / 2;
    const circleHalf = circles.length / 2;

    // Sirkelens geometri i sirkel-boksens px-koordinater (clip-path). Boksen er større enn
    // sirkelen så ankrene har plass til å svinge utover. Symbolets basestørrelse regnes fra
    // sirkeldiameteren (ikke boksen), så logoen får samme proporsjon uansett boksstørrelse.
    const box = disc.clientWidth;
    const cx = box / 2;
    const cy = box / 2;
    const radius = box * 0.36;
    const baseSize = Math.max(1, radius * 2 * SYMBOL_RATIO);

    const apply = (p: LogoParams) => {
      // Svingdiameteren må være > 2× linjetykkelsen, ellers blir den indre svingen negativ –
      // samme klamring som logo-appen gjør.
      const turnDiameter = Math.max(p.turnDiameter, p.thickness * 2.05);
      const params = { thickness: p.thickness, lineLength: p.lineLength, turnDiameter };
      const geom = buildUModule(params);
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
      mirror.setAttribute("transform", uModuleMirror(params));

      // Sentrer symbolet i en kvadratisk viewBox rundt dets midtpunkt, så det forblir midtstilt og
      // fullt synlig mens formen endrer seg. Bare viewBox endres per frame (ingen ny layout).
      // getBBox pakkes inn defensivt: en sjelden feil her skal aldri stoppe animasjonen.
      let box: DOMRect | null = null;
      try {
        box = measure.getBBox();
      } catch {
        box = null;
      }
      if (box && box.width > 0 && box.height > 0) {
        const side = Math.max(box.width, box.height) * 1.08; // litt luft rundt symbolet
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        svg.setAttribute("viewBox", `${cx - side / 2} ${cy - side / 2} ${side} ${side}`);
      }

      // Overordnet størrelse: skaler hele symbolet (midtstilt i sirkelen) så logoen puster inn/ut.
      const size = (baseSize * p.widthScale).toFixed(2);
      svg.setAttribute("width", size);
      svg.setAttribute("height", size);
    };

    // Animasjonen er indikatorens kjernefunksjon (den viser at noe lastes), så den kjører også når
    // brukeren har «redusert bevegelse» på. Den gjentatte inngangs-fade-en er derimot slått av i
    // CSS under prefers-reduced-motion. Symbol og sirkel har hver sin tilfeldige strøm (ny hver gang).
    const motion = createOrganicMotion();
    const circleMotion = createCircleMotion();
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const dt = last === null ? 1 / 60 : (now - last) / 1000;
      last = now;
      apply(motion(dt));
      // Samme pustende sirkel på begge lagene: frost-laget bak og leire-sirkelen foran.
      const clip = `path('${buildCirclePath(cx, cy, radius, circleMotion(dt))}')`;
      frost.style.clipPath = clip;
      disc.style.clipPath = clip;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="em-loader" role="status" aria-live="polite" aria-label="Laster siden …">
      {/* Frostingen ligger i sitt eget lag uten filter-forelder (så backdrop-filter virker),
          mens skyggen ligger på halo-forelderen (så drop-shadow følger den klippede formen i
          stedet for å bli klippet bort). De to lagene deler den samme pustende clip-path-en. */}
      <div className="em-loader__frost" ref={frostRef} aria-hidden="true" />
      <div className="em-loader__halo">
        <div className="em-loader__disc" ref={discRef}>
          <svg
            ref={svgRef}
            className="em-loader__mark"
            width={57}
            height={57}
            viewBox="-77.3 -289.4 790.9 790.9"
            fill="currentColor"
            aria-hidden="true"
          >
            <g ref={measureRef}>
              <g transform="rotate(-45)">
                <UModuleElements />
                <g ref={mirrorRef} transform={uModuleMirror({ thickness: BRAND_MARK_DEFAULTS.thickness })}>
                  <UModuleElements />
                </g>
              </g>
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}

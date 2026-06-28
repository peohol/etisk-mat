"use client";

import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { BRAND_MARK_DEFAULTS, buildUModule, uModuleMirror } from "@etisk-mat/ui";
import {
  buildCirclePath,
  createCircleMotion,
  createOrganicMotion,
  type LogoParams,
} from "./organic-noise";

/* Gjenbrukbar, pustende logo-figur drevet av den organiske gaussiske støyen (se `organic-noise.ts`).
 *
 * To varianter:
 *  - `circle` (lasteindikator/ballong): symbolet i en pustende, frostet leiresirkel med skygge.
 *  - uten `circle` (kortets symbol): bare det morfende symbolet, frittstående.
 *
 * Formen morfer (linjetykkelse, lengde, sving) og puster i størrelse (widthScale), mens symbolet
 * holdes sentrert og fullt synlig via en kvadratisk viewBox rundt dets midtpunkt (getBBox per frame). */

const CIRCLE_RADIUS_RATIO = 0.36; // sirkelens radius som andel av boksen
const SYMBOL_IN_CIRCLE = 0.42; // symbolets basebredde som andel av sirkeldiameteren
const SYMBOL_BARE = 0.78; // symbolets basebredde (uten sirkel) som andel av boksen

function symbolBaseSize(size: number, circle: boolean): number {
  return Math.max(
    1,
    circle ? size * CIRCLE_RADIUS_RATIO * 2 * SYMBOL_IN_CIRCLE : size * SYMBOL_BARE,
  );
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

export type BreathingLogoProps = {
  /** Figurens boksstørrelse i px. */
  size: number;
  /** Tegn den pustende, frostede leiresirkelen + skygge rundt symbolet. */
  circle?: boolean;
  /** Symbolets farge: hvitt (på leiresirkel) eller leirefarget (frittstående). */
  tone?: "white" | "clay";
  /** Mild inngangs-fade (kun opacity). */
  fadeIn?: boolean;
  /**
   * Solid (ugjennomsiktig) sirkel UTEN frost/backdrop-blur, og uten det ekstra frost-laget («tvillingen»
   * som kun finnes for å gi backdrop-blur). Kun relevant med `circle`. Lasteindikatoren bruker den
   * frostede varianten (default); ballongen på ballongsiden er solid.
   */
  solid?: boolean;
  /** Dempet bevegelse: morfingen/pustingen trekkes mot standardformen (subtil – f.eks. i menyen). */
  calm?: boolean;
  /** Render statisk (ingen animasjonsløkke) når brukeren foretrekker redusert bevegelse. */
  respectReducedMotion?: boolean;
  className?: string;
  style?: CSSProperties;
};

export function BreathingLogo({
  size,
  circle = false,
  tone = "white",
  fadeIn = false,
  solid = false,
  calm = false,
  respectReducedMotion = false,
  className,
  style,
}: BreathingLogoProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const frostRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const measureRef = useRef<SVGGElement>(null);
  const mirrorRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    const measure = measureRef.current;
    const mirror = mirrorRef.current;
    if (!svg || !measure || !mirror) return;
    const frost = frostRef.current;
    const disc = discRef.current;

    // De to U-modulene har identisk lokal geometri; bare den andre er punktspeilet. Elementene
    // ligger i dokumentrekkefølge (modul 1, så modul 2), så vi oppdaterer dem parvis.
    const paths = measure.querySelectorAll("path");
    const rects = measure.querySelectorAll("rect");
    const circles = measure.querySelectorAll("circle");
    const pathHalf = paths.length / 2;
    const rectHalf = rects.length / 2;
    const circleHalf = circles.length / 2;

    const cx = size / 2;
    const cy = size / 2;
    const radius = size * CIRCLE_RADIUS_RATIO;
    const baseSize = symbolBaseSize(size, circle);

    const apply = (p: LogoParams) => {
      // Svingdiameteren må være > 2× linjetykkelsen, ellers blir den indre svingen negativ.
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

      // Sentrer symbolet i en kvadratisk viewBox rundt dets midtpunkt. Bare viewBox endres per
      // frame (ingen ny layout). getBBox pakkes inn defensivt så en sjelden feil ikke stopper løkka.
      let bb: DOMRect | null = null;
      try {
        bb = measure.getBBox();
      } catch {
        bb = null;
      }
      if (bb && bb.width > 0 && bb.height > 0) {
        const side = Math.max(bb.width, bb.height) * 1.08; // litt luft rundt symbolet
        const bx = bb.x + bb.width / 2;
        const by = bb.y + bb.height / 2;
        svg.setAttribute("viewBox", `${bx - side / 2} ${by - side / 2} ${side} ${side}`);
      }

      // Overordnet størrelse: symbolet puster inn/ut.
      const px = (baseSize * p.widthScale).toFixed(2);
      svg.setAttribute("width", px);
      svg.setAttribute("height", px);
    };

    // Dempet bevegelse (calm): trekk parameterne mot standardformen så pustingen blir roligere –
    // men fortsatt tydelig levende (ikke så dempet at den ser statisk ut).
    const calmParams = (p: LogoParams): LogoParams => {
      if (!calm) return p;
      const keep = 0.7; // andel av utslaget fra standardformen som beholdes
      const toward = (center: number, value: number) => center + (value - center) * keep;
      return {
        thickness: toward(BRAND_MARK_DEFAULTS.thickness, p.thickness),
        lineLength: toward(BRAND_MARK_DEFAULTS.lineLength, p.lineLength),
        turnDiameter: toward(BRAND_MARK_DEFAULTS.turnDiameter, p.turnDiameter),
        widthScale: toward(1, p.widthScale),
      };
    };

    // Statisk standardform: brukes ved redusert bevegelse (og som utgangspunkt før løkka starter).
    const staticParams: LogoParams = {
      thickness: BRAND_MARK_DEFAULTS.thickness,
      lineLength: BRAND_MARK_DEFAULTS.lineLength,
      turnDiameter: BRAND_MARK_DEFAULTS.turnDiameter,
      widthScale: 1,
    };

    // Redusert bevegelse: render én statisk standardform og dropp animasjonsløkka helt.
    const prefersReduced =
      respectReducedMotion &&
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      apply(staticParams);
      return;
    }

    const motion = createOrganicMotion(); // ny tilfeldig strøm hver gang
    const circleMotion = circle ? createCircleMotion() : null;
    // Tak på ~30 fps for det (tunge) per-frame-arbeidet (geometri-oppdatering, clip-path, og dermed
    // re-rasteriseringen av laget + drop-shadow). Det halverer GPU-/CPU-lasten mot 60 fps, så
    // pustingen kan beholdes uten at den store ballongen overbelaster – en jevn, FORUTSIGBAR takt i
    // stedet for hakking fra overbelastning. Bevegelsen går like fort fordi vi avanserer med den
    // FAKTISK forløpte tiden (`elapsed`) ved hver oppdatering. (Ballongens flyt/flukt/størrelse ligger
    // i StartGates egen, billige løkke som forblir 60 fps – bare transform, ingen re-rasterisering.)
    const FRAME_INTERVAL = 1 / 30;
    let frame = 0;
    let last: number | null = null;
    let acc = 0; // oppsamlet tid siden forrige oppdaterte frame
    const tick = (now: number) => {
      const dt = last === null ? 1 / 60 : (now - last) / 1000;
      last = now;
      acc += dt;
      if (acc >= FRAME_INTERVAL) {
        const elapsed = acc;
        acc = 0;
        apply(calmParams(motion(elapsed)));
        if (circleMotion && disc) {
          // Samme pustende sirkel på lagene: leire-sirkelen foran (alltid), og frost-laget bak når
          // det finnes (den solide ballongen har ikke noe frost-lag).
          const clip = `path('${buildCirclePath(cx, cy, radius, circleMotion(elapsed))}')`;
          if (frost) frost.style.clipPath = clip;
          disc.style.clipPath = clip;
        }
      }
      frame = requestAnimationFrame(tick);
    };

    // Animér KUN mens figuren faktisk er synlig. Menyen rendrer begge nav-variantene samtidig og
    // skjuler den ene per breakpoint med `display:none`; uten denne gatingen ville den skjulte
    // logoen kjørt en usynlig rAF-løkke med geometri-/getBBox-arbeid hver frame. `offsetParent`
    // er null når elementet selv eller en forelder har `display:none`. `resize` fanger opp at en
    // variant blir synlig/skjult når viewporten krysser breakpointet.
    const isHidden = () => wrapperRef.current?.offsetParent == null;
    const start = () => {
      if (!frame) {
        last = null;
        frame = requestAnimationFrame(tick);
      }
    };
    const stop = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const sync = () => (isHidden() ? stop() : start());

    sync();
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("resize", sync);
      stop();
    };
  }, [size, circle, calm, respectReducedMotion]);

  const wrapperStyle = { ...style, "--em-bmark-size": `${size}px` } as CSSProperties;
  const classes = [
    "em-bmark",
    circle ? "" : "em-bmark--bare",
    tone === "clay" ? "em-bmark--clay" : "",
    solid ? "em-bmark--solid" : "",
    fadeIn ? "em-bmark--fade" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const initial = Math.round(symbolBaseSize(size, circle));
  const symbol = (
    <svg
      ref={svgRef}
      className="em-bmark__symbol"
      width={initial}
      height={initial}
      viewBox="-77.3 -289.4 790.9 790.9"
      fill="currentColor"
      aria-hidden="true"
    >
      <g ref={measureRef}>
        <g transform="rotate(-45)">
          <UModuleElements />
          <g
            ref={mirrorRef}
            transform={uModuleMirror({ thickness: BRAND_MARK_DEFAULTS.thickness })}
          >
            <UModuleElements />
          </g>
        </g>
      </g>
    </svg>
  );

  if (!circle) {
    return (
      <div ref={wrapperRef} className={classes} style={wrapperStyle} aria-hidden="true">
        {symbol}
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className={classes} style={wrapperStyle} aria-hidden="true">
      {/* Frostingen ligger i sitt eget lag uten filter-forelder (så backdrop-filter virker), mens
          skyggen ligger på halo-forelderen (så drop-shadow følger den klippede formen). Begge lag
          deler den samme pustende clip-path-en. Den solide varianten dropper frost-laget helt
          (ingen backdrop-blur, ingen «tvilling») – disken er da ugjennomsiktig. */}
      {!solid && <div className="em-bmark__frost" ref={frostRef} />}
      <div className="em-bmark__halo">
        <div className="em-bmark__disc" ref={discRef}>
          {symbol}
        </div>
      </div>
    </div>
  );
}

"use client";

import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

/* Gjenbrukbar, global tooltip. Selve tooltip-boblen portaleres til <body>, så den alltid males
   øverst i stacking-rekkefølgen og aldri klippes av en forelder med `overflow: hidden`/`clip`
   (f.eks. den scrollende filter-railen). Vises på hover og ved tastaturfokus (a11y).

   Egen klient-modul (utenfor den server-trygge `design`-barrelen): `createPortal` finnes ikke i
   `react-dom`s RSC-server-entry, så importen må holdes utenfor moduler som Server Components
   trekker inn. */

interface Coords {
  /** Senterpunkt (px, viewport-koordinater) som boblen sentreres horisontalt mot. */
  centerX: number;
  /** Y-punkt boblen plasseres over (px, viewport). */
  top: number;
  /** Y-punkt boblen plasseres under når den ikke får plass over. */
  bottom: number;
  /** Når true mangler det plass over triggeren → vis boblen under i stedet. */
  below: boolean;
}

const MAX_WIDTH = 260;
const GAP = 8;
const MARGIN = 8;

export function Tooltip({
  content,
  children,
  className,
  style,
}: {
  /** Innholdet som vises i boblen (norsk bokmål, brukerrettet). */
  content: ReactNode;
  /** Triggeren tooltip-en henger på (f.eks. et hjelpe-ikon). */
  children: ReactNode;
  /** Ekstra klasse på trigger-wrapperen. */
  className?: string;
  /** Ekstra stil på trigger-wrapperen. */
  style?: CSSProperties;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [coords, setCoords] = useState<Coords | null>(null);

  const measure = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const r = el.getBoundingClientRect();
    setCoords({
      centerX: r.left + r.width / 2,
      top: r.top - GAP,
      bottom: r.bottom + GAP,
      // Mangler det plass over triggeren (nær toppen av skjermen), legg boblen under i stedet.
      below: r.top < 120,
    });
  }, []);

  const open = coords != null;
  const show = useCallback(() => measure(), [measure]);
  const hide = useCallback(() => setCoords(null), []);

  // Mens boblen er åpen: reposisjoner ved scroll/resize, og lukk på Escape (a11y).
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const onScroll = () => measure();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, measure, hide]);

  // Klem senterpunktet så boblen (med kjent maksbredde) holder seg innenfor viewporten.
  const half = MAX_WIDTH / 2;
  const clampedX =
    coords && typeof window !== "undefined"
      ? Math.min(Math.max(coords.centerX, half + MARGIN), window.innerWidth - half - MARGIN)
      : (coords?.centerX ?? 0);

  const bubble =
    open && typeof document !== "undefined"
      ? createPortal(
          <span
            role="tooltip"
            id={id}
            className="em-tooltip"
            style={{
              left: clampedX,
              ...(coords.below
                ? { top: coords.bottom, transform: "translate(-50%, 0)" }
                : { top: coords.top, transform: "translate(-50%, -100%)" }),
            }}
          >
            {content}
          </span>,
          document.body,
        )
      : null;

  return (
    <span
      ref={triggerRef}
      className={`em-tooltip-trigger${className ? ` ${className}` : ""}`}
      style={style}
      tabIndex={0}
      aria-describedby={open ? id : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {bubble}
    </span>
  );
}

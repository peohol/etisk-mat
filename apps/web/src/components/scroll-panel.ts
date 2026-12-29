"use client";

import { useEffect, type RefObject } from "react";

/* Paneler som ruller for seg selv ved siden av en lang liste. Verdiene brukes bare av layoutene som ber om det. */

const MARGIN = 16;

/** Måler plassen fra toppen av panelet til bunnen av vinduet, så panelet aldri fortsetter under kanten. */
export function useRoomBelow(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const measure = () => {
      const room = window.innerHeight - Math.max(0, panel.getBoundingClientRect().top) - MARGIN;
      panel.style.setProperty("--room-below", `${Math.round(room)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
}

/** Merker om det finnes mer innhold over eller under det som vises. */
export function useScrollHints(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    const mark = () => {
      const { scrollTop, scrollHeight, clientHeight } = scroller;
      scroller.toggleAttribute("data-more-above", scrollTop > 2);
      scroller.toggleAttribute("data-more-below", scrollTop + clientHeight < scrollHeight - 2);
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(scroller);
    for (const child of scroller.children) observer.observe(child);
    scroller.addEventListener("scroll", mark, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", mark);
    };
  }, [ref]);
}

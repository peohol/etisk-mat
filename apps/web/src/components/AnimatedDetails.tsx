"use client";

import { useCallback, useEffect, useRef } from "react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";

/* Gjenbrukbart, animert <details>. Beholder native <details>-semantikk (åpnes/lukkes,
 * tilgjengelig, fungerer uten JS), men animerer åpning OG lukking jevnt.
 *
 * Hvorfor ikke bare CSS? Et lukket native <details> renderer ikke innholdet i det hele tatt
 * (innholdet skjules helt), så det finnes ingen «fra»-tilstand å animere fra når man åpner –
 * og når man lukker fjerner nettleseren innholdet umiddelbart. Begge deler gjør at en ren
 * CSS-overgang hopper i stedet for å gli.
 *
 * Teknikk (CSS grid): innholdet pakkes i en grid med `grid-template-rows: 0fr ↔ 1fr`. 0fr
 * klemmer raden til null (innholdet klippes av en indre `overflow: hidden`), 1fr gir full
 * høyde – og overgangen mellom dem er jevn UTEN å animere `height: auto`. Selve åpne/lukke-
 * koreografien (tving reflow, hold [open] til lukkeanimasjonen er ferdig) styres imperativt
 * her på komponentens egne noder. Vi rører ALDRI React-styrte barn direkte – wrapper-divene
 * er en del av komponentens egen JSX, så React eier hele treet konsistent.
 *
 * Dynamisk innsetting: enhver ny <details> i appen som bruker denne komponenten er animert
 * automatisk – ingen global enhancer/MutationObserver trengs (React rendrer strukturen). */

const TRANSITION_FALLBACK_MS = 400;

/** Kjør `done` når grid-overgangen på `body` er ferdig – med en timeout-fallback i tilfelle
 *  `transitionend` aldri fyres (f.eks. null varighet / skjult element). Idempotent. */
function afterGridTransition(body: HTMLElement, done: () => void): void {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    body.removeEventListener("transitionend", onEnd);
    clearTimeout(timer);
    done();
  };
  const onEnd = (event: TransitionEvent) => {
    if (event.target === body && event.propertyName === "grid-template-rows") finish();
  };
  body.addEventListener("transitionend", onEnd);
  const timer = setTimeout(finish, TRANSITION_FALLBACK_MS);
}

/** Scroll elementet pent på plass etter at det er ekspandert. Sentrert som standard, men
 *  «start» hvis det er høyere enn viewporten (så toppen ikke havner utenfor skjermen). */
function scrollAfterExpanded(element: HTMLElement): void {
  const block: ScrollLogicalPosition =
    element.getBoundingClientRect().height > window.innerHeight ? "start" : "center";
  element.scrollIntoView({ behavior: "smooth", block });
}

export type AnimatedDetailsProps = {
  /** Innholdet i <summary> (alltid synlig, klikkbart). */
  summary: ReactNode;
  /** Innholdet som folder seg ut/inn. */
  children: ReactNode;
  /** Start åpen. */
  defaultOpen?: boolean;
  /** Scroll innholdet pent på plass når det er ferdig ekspandert. */
  scrollIntoViewOnOpen?: boolean;
  className?: string;
  style?: CSSProperties;
  summaryClassName?: string;
  summaryStyle?: CSSProperties;
};

export function AnimatedDetails({
  summary,
  children,
  defaultOpen = false,
  scrollIntoViewOnOpen = false,
  className,
  style,
  summaryClassName,
  summaryStyle,
}: AnimatedDetailsProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  // Sett start-tilstanden imperativt på mount (i stedet for et `open`-prop), slik at React ikke
  // gjeninnfører [open] ved senere re-render og dermed motvirker den imperative lukkingen.
  useEffect(() => {
    // Kun ved mount – `defaultOpen` er en initialverdi, ikke en styrt tilstand.
    if (defaultOpen && detailsRef.current) detailsRef.current.open = true;
  }, [defaultOpen]);

  const handleSummaryClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      // Hindre native instant-toggle – vi styrer [open] selv så lukkingen rekker å animeres.
      event.preventDefault();
      const details = detailsRef.current;
      if (!details) return;
      const body = details.querySelector<HTMLElement>(":scope > .em-details-body");

      // Mangler wrapperen (skal ikke skje): fall tilbake til ren toggle.
      // Merk: vi gater bevisst IKKE på prefers-reduced-motion her. En liten inn-/utfolding av
      // et detalj-felt er ufarlig bevegelse, og mange arbeids-PC-er kjører Windows med
      // «animasjonseffekter av», som slår på reduced-motion – da ville animasjonen aldri vist seg.
      if (!body) {
        details.open = !details.open;
        return;
      }

      if (!details.open) {
        // ── Åpne ──────────────────────────────────────────────────────────────
        details.open = true; // innholdet rendres nå (fra-tilstand finnes)
        body.style.gridTemplateRows = "0fr";
        void body.offsetHeight; // tving reflow så 0fr blir startpunktet for overgangen
        body.style.gridTemplateRows = "1fr";
        afterGridTransition(body, () => {
          body.style.gridTemplateRows = ""; // overlat til CSS (details[open] → 1fr)
          if (scrollIntoViewOnOpen) scrollAfterExpanded(details);
        });
      } else {
        // ── Lukke ─────────────────────────────────────────────────────────────
        // La [open] stå mens animasjonen går – ellers fjerner nettleseren innholdet straks.
        body.style.gridTemplateRows = "1fr";
        void body.offsetHeight; // tving reflow
        body.style.gridTemplateRows = "0fr";
        afterGridTransition(body, () => {
          details.open = false; // fjern [open] FØRST når lukkeanimasjonen er ferdig
          body.style.gridTemplateRows = "";
        });
      }
    },
    [scrollIntoViewOnOpen],
  );

  return (
    <details ref={detailsRef} className={className} style={style}>
      <summary className={summaryClassName} style={summaryStyle} onClick={handleSummaryClick}>
        {summary}
      </summary>
      <div className="em-details-body">
        <div className="em-details-inner">{children}</div>
      </div>
    </details>
  );
}

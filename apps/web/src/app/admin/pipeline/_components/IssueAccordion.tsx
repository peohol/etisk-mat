"use client";

import { useEffect, useRef } from "react";
import type { MouseEvent, ReactNode } from "react";

/*
 * Trekkspillet for problemkortene på vurderingssiden (ADR 0160).
 *
 * Hvert kort er et native <details> med samme grid-animasjon som <AnimatedDetails>
 * (`.em-details-body` / `.em-details-inner` i globals.css), men koordinert: KUN ETT kort er åpent
 * om gangen – å åpne ett lukker de andre – og det åpnede kortet scrolles til vertikal midtstilling.
 * Fargen bærer tilstanden: rød = blokkerende problem, gul = advarsel, grønn = avgjort.
 *
 * `initialOpenId` styres av serveren (første uavgjorte problem, eller kortet admin nettopp
 * gjenåpnet). Endres den mellom rendere (etter lagring/gjenåpning), flytter trekkspillet seg dit
 * animert – slik lukkes et nettopp avgjort kort og det neste åpnes, uten klientlogikk i siden.
 */

const TRANSITION_FALLBACK_MS = 400;

/** Kjør `done` når grid-overgangen er ferdig (med timeout-fallback). Se AnimatedDetails. */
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

/** Scroll kortet til vertikal midtstilling («start» hvis det er høyere enn viewporten). */
function scrollToCenter(element: HTMLElement): void {
  const block: ScrollLogicalPosition =
    element.getBoundingClientRect().height > window.innerHeight ? "start" : "center";
  element.scrollIntoView({ behavior: "smooth", block });
}

export type IssueCardTone = "blocker" | "warning" | "decided";

export interface IssueAccordionCard {
  /** Stabil kort-id (review-issue-id-en). */
  id: string;
  tone: IssueCardTone;
  /** Innholdet i <summary>-raden (chip + overskrift), bygget server-side. */
  summary: ReactNode;
  /** Kortets innhold (skjema eller avgjort-oppsummering), bygget server-side. */
  children: ReactNode;
}

const CARD_TONE_CLASS: Record<IssueCardTone, string> = {
  blocker: "border-red-200 bg-red-50",
  warning: "border-amber-200 bg-amber-50",
  decided: "border-green-200 bg-green-50",
};

export function IssueAccordion({
  cards,
  initialOpenId = null,
}: {
  cards: IssueAccordionCard[];
  /** Kortet som skal stå åpent nå (server-styrt). `null` ⇒ alle lukket. */
  initialOpenId?: string | null;
}) {
  const refs = useRef(new Map<string, HTMLDetailsElement>());
  const firstRun = useRef(true);

  const bodyOf = (details: HTMLDetailsElement) =>
    details.querySelector<HTMLElement>(":scope > .em-details-body");

  const animateOpen = (details: HTMLDetailsElement, scroll: boolean) => {
    const body = bodyOf(details);
    if (!body) {
      details.open = true;
      return;
    }
    details.open = true; // innholdet rendres nå (fra-tilstand finnes)
    body.style.gridTemplateRows = "0fr";
    void body.offsetHeight; // tving reflow så 0fr blir startpunktet
    body.style.gridTemplateRows = "1fr";
    afterGridTransition(body, () => {
      body.style.gridTemplateRows = "";
      if (scroll) scrollToCenter(details);
    });
  };

  const animateClose = (details: HTMLDetailsElement) => {
    const body = bodyOf(details);
    if (!body) {
      details.open = false;
      return;
    }
    body.style.gridTemplateRows = "1fr";
    void body.offsetHeight;
    body.style.gridTemplateRows = "0fr";
    afterGridTransition(body, () => {
      details.open = false; // fjern [open] først når lukkeanimasjonen er ferdig
      body.style.gridTemplateRows = "";
    });
  };

  /** Åpne ett kort og lukk alle andre (trekkspill-invarianten). */
  const openOnly = (id: string | null, scroll: boolean) => {
    for (const [cardId, details] of refs.current) {
      if (cardId !== id && details.open) animateClose(details);
    }
    if (id !== null) {
      const target = refs.current.get(id);
      if (target && !target.open) animateOpen(target, scroll);
    }
  };

  const handleSummaryClick = (id: string) => (event: MouseEvent<HTMLElement>) => {
    // Hindre native instant-toggle – vi styrer [open] selv så lukkingen animeres.
    event.preventDefault();
    const target = refs.current.get(id);
    if (!target) return;
    if (target.open) {
      animateClose(target); // å lukke det åpne kortet er lov (alle lukket)
      return;
    }
    openOnly(id, true);
  };

  // Server-styrt åpning: ved mount åpnes startkortet uten animasjon/scroll (rolig sidelast);
  // når `initialOpenId` ENDRES (etter lagring/gjenåpning) flyttes trekkspillet dit animert.
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      if (initialOpenId !== null) {
        const target = refs.current.get(initialOpenId);
        if (target) target.open = true;
      }
      return;
    }
    openOnly(initialOpenId, true);
    // openOnly bruker kun refs (stabil) – kun prop-endringen skal utløse flyttingen.
  }, [initialOpenId]);

  return (
    <div className="space-y-3">
      {cards.map((card) => (
        <details
          key={card.id}
          id={`problem-${card.id}`}
          ref={(node) => {
            if (node) refs.current.set(card.id, node);
            else refs.current.delete(card.id);
          }}
          className={`group rounded-xl border ${CARD_TONE_CLASS[card.tone]}`}
        >
          <summary
            onClick={handleSummaryClick(card.id)}
            className="flex cursor-pointer list-none items-center gap-2 p-3 [&::-webkit-details-marker]:hidden"
          >
            {card.summary}
            <span
              aria-hidden
              className="ml-auto text-gray-400 transition-transform group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          <div className="em-details-body">
            <div className="em-details-inner">
              <div className="px-3 pb-3">{card.children}</div>
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}

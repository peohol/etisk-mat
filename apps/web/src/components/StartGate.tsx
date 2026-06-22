"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { BreathingLogo } from "./BreathingLogo";
import { BALLOON_MAX_SCALE, createBalloonMotion, type MousePos } from "./balloon-motion";

/* «Startside-gate» / ballongside: et lite hinder for å se siden mens Etisk mat er under utvikling.
 *
 * Ved innlasting møter man et kort midt på siden (hvitt, 50 % gjennomsiktig, frostet som
 * lasteindikatoren) med det pustende, leirefargede logosymbolet og en kort tekst. Bak kortet
 * svever en «ballong» – samme figur som lasteindikatoren – rundt i rolige, brownske bevegelser,
 * spretter mot vinduskantene og puster fra veldig liten til veldig stor. Den viser at appen lever.
 * Kommer musepekeren for nær, fyker ballongen unna (bort fra pekeren, eller forbi den mot midten om
 * den ellers ville blitt presset inn i et hjørne) – så man aldri helt klarer å «gripe» den.
 *
 * For å komme videre til siden må man trykke tre ganger på kortet innen ett sekund – et bevisst
 * skjult triks, så de fleste blir værende på ballongsiden. Når man har passert, huskes det for
 * resten av fane-økten (sessionStorage). */

const PASSED_KEY = "etiskmat:gate-passed";
const BALLOON_SIZE = 150; // ballongfigurens visuelle basestørrelse i px (ved skala 1.0)
// Selve figuren rendres i sin STØRSTE størrelse og skaleres bare ned via CSS-transform, så den
// forblir skarp når den er stor (oppskalering av et rasterisert lag gir uskarphet/pikselering).
const BALLOON_RENDER_SIZE = Math.round(BALLOON_SIZE * BALLOON_MAX_SCALE);
const TRIPLE_WINDOW_MS = 1000;
const REQUIRED_TAPS = 3;

export function StartGate() {
  const [open, setOpen] = useState(true);
  const gateRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const balloonRef = useRef<HTMLDivElement>(null);
  const tapsRef = useRef<number[]>([]);
  // Musepekerens posisjon (viewport-px) så ballongen kan rømme fra den. `null` = ingen peker.
  const mouseRef = useRef<MousePos | null>(null);

  // Hopp over porten hvis man allerede har passert i denne fane-økten.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(PASSED_KEY) === "1") setOpen(false);
    } catch {
      // sessionStorage utilgjengelig (privatmodus o.l.) – vis porten som normalt.
    }
  }, []);

  // Mens porten er åpen: gjør resten av siden inert (ikke fokuserbar/lesbar) og flytt fokus inn i
  // kortet, så tastatur-/skjermleserbrukere ikke kan tabbe gjennom det skjulte innholdet bak.
  useEffect(() => {
    if (!open) return;
    const gate = gateRef.current;
    const parent = gate?.parentElement;
    if (!gate || !parent) return;
    const hidden = Array.from(parent.children).filter(
      (el): el is HTMLElement => el !== gate && el instanceof HTMLElement,
    );
    for (const el of hidden) {
      el.setAttribute("inert", "");
      el.setAttribute("aria-hidden", "true");
    }
    cardRef.current?.focus();
    // Lås scroll på siden bak, så ingenting (f.eks. menyen) kan dras inn i syne på mobil når
    // adressefeltet trekkes inn ved scroll.
    document.documentElement.classList.add("em-gate-locked");
    return () => {
      for (const el of hidden) {
        el.removeAttribute("inert");
        el.removeAttribute("aria-hidden");
      }
      document.documentElement.classList.remove("em-gate-locked");
    };
  }, [open]);

  // Følg musepekeren (viewport-koordinater) så ballongen kan rømme fra den. Gjelder mus/penn, ikke
  // berøring (ingen peker å rømme fra). Nullstilles når pekeren forlater vinduet/fanen.
  useEffect(() => {
    if (!open) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      mouseRef.current = { x: event.clientX, y: event.clientY };
    };
    const clear = () => {
      mouseRef.current = null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("blur", clear);
    document.documentElement.addEventListener("mouseleave", clear);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("blur", clear);
      document.documentElement.removeEventListener("mouseleave", clear);
    };
  }, [open]);

  // Ballongens fysikk: rolig brownsk drift + kant-sprett + størrelse + flukt fra pekeren, satt via
  // transform per frame.
  useEffect(() => {
    if (!open) return;
    const el = balloonRef.current;
    if (!el) return;

    // Ballongen skal ALLTID sveve fullt: ballongsiden er en midlertidig utviklings-gate, ikke en del
    // av det vanlige brukergrensesnittet, så vi respekterer bevisst IKKE «prefers-reduced-motion» her
    // (pustingen via BreathingLogo kjører uansett alltid).
    const motion = createBalloonMotion();
    const baseRadius = BALLOON_SIZE * 0.36; // ≈ den synlige sirkelens radius
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const dt = last === null ? 1 / 60 : (now - last) / 1000;
      last = now;
      const s = motion(dt, window.innerWidth, window.innerHeight, baseRadius, mouseRef.current);
      // Figuren rendres i full størrelse og skaleres bare NED (skarpt). Visuell størrelse =
      // BALLOON_RENDER_SIZE × cssScale = BALLOON_SIZE × s.scale, så bevegelsen er uendret.
      const cssScale = Math.min(1, s.scale / BALLOON_MAX_SCALE);
      const tx = (s.x - BALLOON_RENDER_SIZE / 2).toFixed(1);
      const ty = (s.y - BALLOON_RENDER_SIZE / 2).toFixed(1);
      // rotate() om figurens senter (standard transform-origin) – fritt, ubegrenset spinn.
      el.style.transform = `translate(${tx}px, ${ty}px) scale(${cssScale.toFixed(3)}) rotate(${s.rotation.toFixed(2)}deg)`;
      el.style.opacity = "1"; // avsløres først når den er posisjonert (unngår blink øverst til venstre)
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const registerTap = () => {
    const now = Date.now();
    const recent = tapsRef.current.filter((t) => now - t < TRIPLE_WINDOW_MS);
    recent.push(now);
    tapsRef.current = recent;
    if (recent.length >= REQUIRED_TAPS) {
      tapsRef.current = [];
      try {
        sessionStorage.setItem(PASSED_KEY, "1");
      } catch {
        // ignorer – porten lukkes uansett for denne visningen
      }
      setOpen(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.repeat) return; // tasterepetisjon (hold inne) skal ikke telle som flere trykk
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      registerTap();
    }
  };

  if (!open) return null;
  return (
    <div className="em-gate" ref={gateRef}>
      <div className="em-gate__balloon" ref={balloonRef} aria-hidden="true">
        <BreathingLogo circle solid tone="white" size={BALLOON_RENDER_SIZE} />
      </div>
      <div
        className="em-gate__card"
        ref={cardRef}
        role="button"
        tabIndex={0}
        onClick={registerTap}
        onKeyDown={onKeyDown}
      >
        <BreathingLogo circle={false} tone="clay" size={76} />
        <p className="em-gate__text">
          Her kommer Etisk mat — en levende matlagingsapp som hjelper deg med å spise sunt, godt og
          etisk.
        </p>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { BreathingLogo } from "./BreathingLogo";
import { createBalloonMotion } from "./balloon-motion";

/* «Startside-gate» / ballongside: et lite hinder for å se siden mens Etisk mat er under utvikling.
 *
 * Ved innlasting møter man et kort midt på siden (hvitt, 50 % gjennomsiktig, frostet som
 * lasteindikatoren) med det pustende, leirefargede logosymbolet og en kort tekst. Bak kortet
 * svever en «ballong» – samme figur som lasteindikatoren – rundt i rolige, brownske bevegelser,
 * spretter mot vinduskantene og puster fra veldig liten til veldig stor. Den viser at appen lever.
 *
 * For å komme videre til siden må man trykke tre ganger på kortet innen ett sekund – et bevisst
 * skjult triks, så de fleste blir værende på ballongsiden. Når man har passert, huskes det for
 * resten av fane-økten (sessionStorage). */

const PASSED_KEY = "etiskmat:gate-passed";
const BALLOON_SIZE = 150; // ballongfigurens basestørrelse i px (skaleres av fysikken)
const TRIPLE_WINDOW_MS = 1000;
const REQUIRED_TAPS = 3;

export function StartGate() {
  const [open, setOpen] = useState(true);
  const balloonRef = useRef<HTMLDivElement>(null);
  const tapsRef = useRef<number[]>([]);

  // Hopp over porten hvis man allerede har passert i denne fane-økten.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(PASSED_KEY) === "1") setOpen(false);
    } catch {
      // sessionStorage utilgjengelig (privatmodus o.l.) – vis porten som normalt.
    }
  }, []);

  // Ballongens fysikk: rolig brownsk drift + kant-sprett + størrelse, satt via transform per frame.
  useEffect(() => {
    if (!open) return;
    const el = balloonRef.current;
    if (!el) return;

    // Respekter «redusert bevegelse»: la ballongen ligge rolig sentrert (den puster fortsatt mildt
    // via BreathingLogo), uten den store flyte-/skaleringsbevegelsen.
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      const tx = (window.innerWidth / 2 - BALLOON_SIZE / 2).toFixed(1);
      const ty = (window.innerHeight / 2 - BALLOON_SIZE / 2).toFixed(1);
      el.style.transform = `translate(${tx}px, ${ty}px)`;
      el.style.opacity = "1";
      return;
    }

    const motion = createBalloonMotion();
    const baseRadius = BALLOON_SIZE * 0.36; // ≈ den synlige sirkelens radius
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const dt = last === null ? 1 / 60 : (now - last) / 1000;
      last = now;
      const s = motion(dt, window.innerWidth, window.innerHeight, baseRadius);
      const tx = (s.x - BALLOON_SIZE / 2).toFixed(1);
      const ty = (s.y - BALLOON_SIZE / 2).toFixed(1);
      el.style.transform = `translate(${tx}px, ${ty}px) scale(${s.scale.toFixed(3)})`;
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
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      registerTap();
    }
  };

  if (!open) return null;
  return (
    <div className="em-gate">
      <div className="em-gate__balloon" ref={balloonRef} aria-hidden="true">
        <BreathingLogo circle tone="white" size={BALLOON_SIZE} />
      </div>
      <div className="em-gate__card" role="button" tabIndex={0} onClick={registerTap} onKeyDown={onKeyDown}>
        <BreathingLogo circle={false} tone="clay" size={76} className="em-gate__symbol" />
        <p className="em-gate__text">
          Her kommer Etisk mat — en levende matlagingsapp som hjelper deg med å spise sunt, godt og
          etisk.
        </p>
      </div>
    </div>
  );
}

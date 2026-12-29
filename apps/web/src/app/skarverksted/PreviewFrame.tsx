"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FrameControl, registerFrame } from "./frame";
import type { Screen } from "./screens";
import type { ScoreConfig } from "./settings";
import styles from "./workshop.module.css";

/* Én ekte side av appen i en ramme, med valgt skårdesign. Fordi det er en ramme, gjelder appens egne
 * regler for smale og brede skjermer akkurat som på en mobil eller en PC. */

const POLL_MS = 120;
const PREPARE_TRIES = 80;
const HYDRATION_MS = 250;
const PATIENCE_MS = 900;

export interface FrameSize {
  width: number;
  height: number;
  scale: number;
}

export function PreviewFrame({
  name,
  config,
  screen,
  path,
  visit,
  size,
  filter,
  onControl,
  onNavigate,
  onScroll,
  onKey,
  onUse,
}: {
  name: string;
  config: ScoreConfig;
  screen: Screen;
  path: string;
  /** Øker når brukeren velger en side på nytt, så rammen går dit selv om adressen er den samme. */
  visit: number;
  size: FrameSize;
  /** CSS-filter som etterlikner et annet fargesyn. */
  filter: string | undefined;
  onControl: (control: FrameControl | null) => void;
  /** Brukeren har trykket på en lenke inne i appen. */
  onNavigate: (path: string) => void;
  onScroll: (doc: Document) => void;
  onKey: (event: KeyboardEvent) => void;
  /** Brukeren ruller eller trykker i denne rammen. */
  onUse: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const controlRef = useRef<FrameControl | null>(null);
  const shownPath = useRef("");
  /** Den forrige siden, som blir stående i rammen til den nye er hentet. */
  const leaving = useRef<Document | null>(null);
  const pending = useRef<{ screen: Screen; triesLeft: number } | null>(null);
  const [ready, setReady] = useState(false);

  const shrunk = size.scale !== 1;
  const latest = useRef({ config, onControl, onNavigate, onScroll, onKey, onUse });
  latest.current = { config, onControl, onNavigate, onScroll, onKey, onUse };

  const attach = useCallback((doc: Document) => {
    const control = new FrameControl(doc);
    controlRef.current = control;
    latest.current.onControl(control);
    control.apply(latest.current.config);
    const listen = { passive: true, capture: true };
    for (const type of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      doc.addEventListener(type, () => latest.current.onUse(), listen);
    }
    doc.addEventListener("scroll", () => latest.current.onScroll(doc), listen);
    doc.addEventListener("keydown", (event) => latest.current.onKey(event));
  }, []);

  useEffect(
    () =>
      registerFrame({
        view: () => frameRef.current?.contentWindow ?? null,
        config: () => latest.current.config,
      }),
    [],
  );

  // Går til siden som er valgt.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    pending.current = { screen, triesLeft: PREPARE_TRIES };
    if (shownPath.current === path) {
      controlRef.current?.doc.querySelector<HTMLElement>(".em-overlay .em-sheet__close")?.click();
      return;
    }
    shownPath.current = path;
    setReady(false);
    leaving.current = controlRef.current?.doc ?? null;
    frame.contentWindow?.location.replace(path);
  }, [screen, path, visit]);

  // Følger med på siden i rammen: nye dokumenter, lenker som er trykket på, og det som skal gjøres når den er klar.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const view = frameRef.current?.contentWindow;
      const doc = view?.document;
      if (!view || !doc?.body || doc.readyState === "loading" || doc.URL === "about:blank") return;
      if (doc === leaving.current) return;
      leaving.current = null;
      if (controlRef.current?.doc !== doc) attach(doc);

      // Siden er skjult til React har tatt over, så man ikke ser dagens design blinke forbi.
      // Den venter ikke på alle bildene.
      const [visitTiming] = view.performance.getEntriesByType("navigation");
      const parsedAt =
        (visitTiming as PerformanceNavigationTiming | undefined)?.domInteractive ?? 0;
      const slow = parsedAt > 0 && view.performance.now() - parsedAt > PATIENCE_MS;
      if ((doc.readyState === "complete" || slow) && !controlRef.current?.shown) {
        controlRef.current!.shown = true;
        window.setTimeout(() => setReady(true), HYDRATION_MS);
      }

      const current = view.location.pathname + view.location.search;
      if (current !== shownPath.current) {
        shownPath.current = current;
        pending.current = null;
        latest.current.onNavigate(current);
      }
      const job = pending.current;
      if (!job || doc.readyState !== "complete") return;
      job.triesLeft -= 1;
      if (!job.screen.prepare || job.screen.prepare(doc) || job.triesLeft <= 0) {
        pending.current = null;
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [attach]);

  useEffect(() => controlRef.current?.apply(config), [config]);

  useEffect(() => () => latest.current.onControl(null), []);

  return (
    <div
      className={styles.device}
      style={{ width: size.width * size.scale, height: size.height * size.scale }}
    >
      <iframe
        ref={frameRef}
        title={`Etisk mat med ${name}`}
        data-ready={ready}
        style={{
          width: size.width,
          height: size.height,
          filter,
          transform: shrunk ? `scale(${size.scale})` : undefined,
        }}
      />
      {ready ? null : (
        <p className={styles.loading} role="status">
          Henter siden …
        </p>
      )}
    </div>
  );
}

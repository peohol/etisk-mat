"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FrameLayout, registerFrame } from "./frame";
import type { Screen } from "./screens";
import type { LayoutConfig } from "./settings";
import styles from "./workshop.module.css";

/* Én ekte side av appen i en ramme, med valgt layout lagt oppå. Fordi det er en ramme, gjelder appens egne
 * regler for smale og brede skjermer akkurat som på en mobil eller en PC. */

const POLL_MS = 120;
const PREPARE_TRIES = 80;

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
  onControl,
  onNavigate,
  onScroll,
  onKey,
  onUse,
}: {
  name: string;
  config: LayoutConfig;
  screen: Screen;
  path: string;
  /** Øker når brukeren velger en side på nytt, så rammen går dit selv om adressen er den samme. */
  visit: number;
  size: FrameSize;
  onControl: (control: FrameLayout | null) => void;
  /** Brukeren har trykket på en lenke inne i appen. */
  onNavigate: (path: string) => void;
  onScroll: (doc: Document) => void;
  onKey: (event: KeyboardEvent) => void;
  /** Brukeren ruller eller trykker i denne rammen. */
  onUse: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const controlRef = useRef<FrameLayout | null>(null);
  const shownPath = useRef("");
  /** Den forrige siden, som blir stående i rammen til den nye er hentet. */
  const leaving = useRef<Document | null>(null);
  const pending = useRef<{ screen: Screen; triesLeft: number } | null>(null);
  const [ready, setReady] = useState(false);

  const shrunk = size.scale !== 1;
  const latest = useRef({ config, shrunk, onControl, onNavigate, onScroll, onKey, onUse });
  latest.current = { config, shrunk, onControl, onNavigate, onScroll, onKey, onUse };

  const attach = useCallback((doc: Document) => {
    const control = new FrameLayout(doc);
    controlRef.current = control;
    latest.current.onControl(control);
    control.setShrunk(latest.current.shrunk);
    control.apply(latest.current.config);
    setReady(true);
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
  useEffect(() => controlRef.current?.setShrunk(shrunk), [shrunk]);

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

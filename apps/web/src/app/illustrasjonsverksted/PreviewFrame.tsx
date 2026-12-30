"use client";

import { useEffect, useRef, useState } from "react";
import { writeState, type FrameState } from "./frame-link";
import styles from "./workshop.module.css";

/* Én side av appen i en ramme, så appens egne regler for smale og brede skjermer gjelder akkurat som på en mobil eller
   en PC. Når oppsettet byttes, tegnes bare illustrasjonen på nytt, og siden blir stående der den er rullet. */

export interface FrameSize {
  width: number;
  height: number;
  scale: number;
}
/** Tiden React trenger på å ta over siden, så man ikke ser dagens design blinke forbi. */
const HYDRATION_MS = 350;

export function PreviewFrame({
  title,
  path,
  state,
  size,
  onKey,
  onScroll,
  onUse,
  register,
}: {
  title: string;
  path: string;
  state: FrameState;
  size: FrameSize;
  onKey: (event: KeyboardEvent) => void;
  onScroll: (view: Window) => void;
  /** Brukeren ruller eller trykker i denne rammen. */
  onUse: () => void;
  register: (view: Window | null) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState<string | null>(null);
  const latest = useRef({ state, onKey, onScroll, onUse, register });
  latest.current = { state, onKey, onScroll, onUse, register };

  useEffect(() => {
    const view = ref.current?.contentWindow;
    if (view && ready === path) writeState(view, state);
  }, [state, ready, path]);

  useEffect(() => () => latest.current.register(null), []);

  const attach = () => {
    const view = ref.current?.contentWindow;
    if (!view) return;
    writeState(view, latest.current.state);
    latest.current.register(view);
    const listen = { passive: true, capture: true };
    for (const type of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      view.addEventListener(type, () => latest.current.onUse(), listen);
    }
    view.addEventListener("scroll", () => latest.current.onScroll(view), listen);
    view.addEventListener("keydown", (event) => latest.current.onKey(event));
    window.setTimeout(() => setReady(path), HYDRATION_MS);
  };

  return (
    <div
      className={styles.device}
      style={{ width: size.width * size.scale, height: size.height * size.scale }}
    >
      <iframe
        ref={ref}
        src={path}
        title={title}
        data-ready={ready === path}
        onLoad={attach}
        style={{
          width: size.width,
          height: size.height,
          transform: size.scale === 1 ? undefined : `scale(${size.scale})`,
        }}
      />
      {ready === path ? null : (
        <p className={styles.loading} role="status">
          Henter siden …
        </p>
      )}
    </div>
  );
}

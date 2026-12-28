"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "@etisk-mat/ui";

/* Kroker for layoutverkstedet (bare i prototypen). Uten valg fra verkstedet er alt usynlig og uten virkning, så
   appen ser ut nøyaktig som i produksjon. Selve utformingen ligger i app/layoutverksted/variants.css. */

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
};

/** Verdien verkstedet har satt for en innstilling som må styres fra React. `null` når den er som i dag. */
export function useLayoutChoice(name: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.getAttribute(`data-lx-${name}`),
    () => null,
  );
}

/** Forklaringer som kan foldes sammen bak en knapp når layouten ber om det. */
export function Notes({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lx-notes" data-open={open}>
      <button
        type="button"
        className="lx-only lx-notes__toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="info" size={14} />
        {label}
        <Icon name="chevronDown" size={13} />
      </button>
      {children}
    </div>
  );
}

/** Skriver høyden til et element som `--lx-height`, så en spalte som er høyere enn skjermen kan stå fast med
    bunnen synlig i stedet for å gjemme innhold i et eget rullefelt. */
export function measureHeight(element: HTMLElement | null) {
  if (!element) return;
  const observer = new ResizeObserver(() =>
    element.style.setProperty("--lx-height", `${element.offsetHeight}px`),
  );
  observer.observe(element);
  return () => observer.disconnect();
}

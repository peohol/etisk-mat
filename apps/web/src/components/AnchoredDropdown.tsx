"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode, RefObject } from "react";

/*
 * Nedtrekksliste som forankres til et input-felt, men rendres i en portal på <body>. Slik unngår vi
 * at listen klippes av en forelder med `overflow: hidden` (f.eks. `.em-card`). Posisjonen (fast,
 * i klient-koordinater) følger ankeret ved scroll og endring av vindusstørrelse.
 */
export function AnchoredDropdown({
  anchorRef,
  open,
  children,
  maxHeight = 280,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  children: ReactNode;
  maxHeight?: number;
}) {
  const [rect, setRect] = useState<{ left: number; top: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) {
      setRect(null);
      return;
    }
    const update = () => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ left: r.left, top: r.bottom + 4, width: r.width });
    };
    update();
    // `capture: true` fanger scroll i alle forfedre, ikke bare på window.
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, anchorRef]);

  if (!open || !rect || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="listbox"
      style={{
        position: "fixed",
        left: rect.left,
        top: rect.top,
        width: rect.width,
        maxHeight,
        overflowY: "auto",
        zIndex: 1000,
        border: "1px solid var(--em-line-strong)",
        borderRadius: "var(--em-r)",
        background: "var(--em-bg, #fff)",
        boxShadow: "0 12px 32px rgba(0, 0, 0, 0.14)",
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

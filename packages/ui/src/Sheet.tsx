"use client";

import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

/* Bunn-sheet (mobil) / sentrert modal (desktop). Presentasjon; lukking styres av forelder.

   Egen klient-modul (ikke i den server-trygge `design`-barrelen): `createPortal` er en klient-only
   API som ikke finnes i `react-dom`s RSC-server-entry, så importen må holdes utenfor moduler som
   Server Components trekker inn (f.eks. `CaveatBox`). */
/** Vinduene som er åpne, med det øverste sist. Bare det øverste svarer på tastaturet. */
const openSheets: HTMLElement[] = [];

let scrollLocks = 0;
let unlockScroll = () => {};

/**
 * Låser rullingen av siden bak. Låsen er felles for alle åpne vinduer og slippes når det siste lukkes, så rekkefølgen
 * de lukkes i, ikke har noe å si (et vindu kan åpnes fra et annet, og begge kan forsvinne samtidig).
 */
function lockPageScroll(): () => void {
  if (scrollLocks++ === 0) {
    const roots = [document.documentElement, document.body];
    const previous = roots.map(({ style }) => style.overflow);
    roots.forEach(({ style }) => (style.overflow = "hidden"));
    unlockScroll = () => roots.forEach(({ style }, i) => (style.overflow = previous[i] ?? ""));
  }
  return () => {
    if (--scrollLocks === 0) unlockScroll();
  };
}

export function Sheet({
  title,
  subtitle,
  onClose,
  headRight,
  centered,
  dense,
  full,
  footer,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  headRight?: ReactNode;
  centered?: boolean;
  /** Tettere innhold, så hele vinduet får plass på en liten skjerm. */
  dense?: boolean;
  /** Dekker hele skjermen, som et eget vindu. */
  full?: boolean;
  /** Står fast nederst, under innholdet som ruller. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  // Hold en fersk referanse til onClose uten å re-kjøre fokus-effekten (som ellers ville flyttet
  // fokus tilbake til start hver gang forelderen re-rendrer med en ny onClose-identitet).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Lås scroll på bakgrunnen mens sheeten er åpen, så innholdet bak ikke kan rulles (særlig på
  // mobil der bunn-sheeten dekker mindre av skjermen).
  useEffect(() => {
    if (typeof document === "undefined") return;
    return lockPageScroll();
  }, []);

  // Fokushåndtering for modalen. Siden overlayet portaleres til <body> (se nederst) ligger det ikke
  // lenger ved siden av trigger-knappen i DOM-en, så uten dette ville Tab fortsatt vandret gjennom
  // siden bak. Vi: (1) flytter fokus inn i dialogen ved åpning, (2) feller Tab/Shift+Tab innenfor
  // dialogen, (3) lukker på Escape, og (4) gir fokus tilbake til elementet som åpnet modalen.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || typeof document === "undefined") return;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusable = () =>
      Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);

    (focusable()[0] ?? sheet).focus();

    openSheets.push(sheet);
    const onKeyDown = (event: KeyboardEvent) => {
      if (openSheets.at(-1) !== sheet) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        event.preventDefault();
        sheet.focus();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === sheet)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      openSheets.splice(openSheets.indexOf(sheet), 1);
      previouslyFocused?.focus?.();
    };
  }, []);

  const headStyle: CSSProperties | undefined = centered ? { paddingTop: 16 } : undefined;
  const overlay = (
    <div
      className={[
        "em-overlay",
        centered && "em-overlay--centered",
        dense && "em-overlay--dense",
        full && "em-overlay--full",
      ]
        .filter(Boolean)
        .join(" ")}
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={sheetRef}
        className="em-sheet"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
      >
        {!centered && !full ? <div className="em-sheet__grab" /> : null}
        <div className="em-sheet__head" style={headStyle}>
          <div style={{ minWidth: 0 }}>
            <h3 className="em-display" style={{ fontSize: 19, lineHeight: 1.15 }}>
              {title}
            </h3>
            {subtitle ? (
              <p className="em-muted" style={{ fontSize: 12.5, marginTop: 3 }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {headRight}
            <button type="button" className="em-sheet__close" onClick={onClose} aria-label="Lukk">
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
        <div className="em-sheet__body">{children}</div>
        {footer ? <div className="em-sheet__foot">{footer}</div> : null}
      </div>
    </div>
  );
  // Portaler overlayet til <body> så modalen alltid ligger øverst i stacking-rekkefølgen,
  // uavhengig av hvor den monteres. Uten dette fanges overlayet i forelderens stacking-kontekst
  // (f.eks. den sticky filter-railen), og positionerte/transformerte kort-elementer – stjernene
  // (position: relative) eller et kort som løftes med transform på hover – kan male seg foran
  // modalen. <body> finnes kun i nettleseren; SSR har ingen, men forelderen rendrer uansett Sheet
  // kun klient-side (når den er åpnet), så vi faller trygt tilbake til inline-rendring der.
  return typeof document !== "undefined" ? createPortal(overlay, document.body) : overlay;
}

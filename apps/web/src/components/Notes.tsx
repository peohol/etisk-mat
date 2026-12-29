"use client";

import { Children, useId, useState, type ReactNode } from "react";
import { Icon } from "@etisk-mat/ui";

/** Forklaringer som ligger bak en knapp, så de er lette å finne uten å fylle siden. Uten innhold vises ingenting. */
export function Notes({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (Children.toArray(children).length === 0) return null;
  return (
    <>
      <button
        type="button"
        className="em-notes__toggle"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon name="info" size={14} />
        {label}
        <Icon name="chevronDown" size={13} />
      </button>
      {open ? (
        <div className="em-notes" id={id}>
          {children}
        </div>
      ) : null}
    </>
  );
}

"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { EXCERPTS, INITIAL_SAMPLE_STATE } from "./excerpts";
import { SET_LABELS, type IconSetId } from "./sets";
import styles from "./workshop.module.css";

const VIEWS: readonly { id: string; label: string; sets: readonly IconSetId[] }[] = [
  { id: "nature", label: SET_LABELS.nature, sets: ["nature"] },
  { id: "today", label: SET_LABELS.today, sets: ["today"] },
  { id: "both", label: "Side om side", sets: ["today", "nature"] },
];

/** Lenkene i utsnittene er bare til å se på. */
const keepOnPage = (event: MouseEvent) => {
  if (event.target instanceof Element && event.target.closest("a")) event.preventDefault();
};

export function Workshop() {
  const [view, setView] = useState(VIEWS[0]!);
  const [sample, setSample] = useState(INITIAL_SAMPLE_STATE);
  const listRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<{ element: Element; top: number } | null>(null);

  // Én eller to kolonner gir ulik høyde. Hold utsnittet man ser på, på samme sted.
  const changeView = (next: (typeof VIEWS)[number]) => {
    const visible = [...(listRef.current?.children ?? [])].find(
      (element) => element.getBoundingClientRect().bottom > 160,
    );
    anchorRef.current = visible
      ? { element: visible, top: visible.getBoundingClientRect().top }
      : null;
    setView(next);
  };
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    anchorRef.current = null;
    window.scrollBy({
      top: anchor.element.getBoundingClientRect().top - anchor.top,
      behavior: "instant",
    });
  }, [view]);

  return (
    <>
      <fieldset className={styles.switcher}>
        <legend className="sr-only">Hvilke ikoner som vises</legend>
        {VIEWS.map((option) => (
          <label key={option.id} className={styles.choice}>
            <input
              type="radio"
              name="visning"
              checked={view === option}
              onChange={() => changeView(option)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </fieldset>

      <div ref={listRef}>
        {EXCERPTS.map(({ id, title, note, Excerpt }) => (
          <section key={id} className={styles.excerpt} aria-labelledby={id}>
            <h2 id={id} className="em-display">
              {title}
            </h2>
            <p className="em-muted">{note}</p>
            <div className={styles.panes} data-count={view.sets.length} onClickCapture={keepOnPage}>
              {view.sets.map((set) => (
                <div key={set} role="group" aria-label={SET_LABELS[set]}>
                  {view.sets.length > 1 ? (
                    <p className={styles.paneLabel}>{SET_LABELS[set]}</p>
                  ) : null}
                  <Excerpt set={set} state={sample} onChange={setSample} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

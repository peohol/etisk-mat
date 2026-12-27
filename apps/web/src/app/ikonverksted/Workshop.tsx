"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { EXCERPTS, INITIAL_SAMPLE_STATE } from "./excerpts";
import { MotifIcon } from "./MotifIcon";
import { ICON_SETS, isIconSetId, setLabel, type IconSetId } from "./sets";
import styles from "./workshop.module.css";

const labelOf = (id: IconSetId): string => {
  const set = ICON_SETS.find((candidate) => candidate.id === id);
  return set ? setLabel(set) : "";
};

/** Lenkene i utsnittene er bare til å se på. */
const keepOnPage = (event: MouseEvent) => {
  if (event.target instanceof Element && event.target.closest("a")) event.preventDefault();
};

export function Workshop({
  initialSet,
  initialCompare,
}: {
  initialSet: IconSetId;
  initialCompare: IconSetId | null;
}) {
  const [set, setSet] = useState(initialSet);
  const [compare, setCompare] = useState(initialCompare);
  const [sample, setSample] = useState(INITIAL_SAMPLE_STATE);
  const listRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<{ element: Element; top: number } | null>(null);

  // Lenken i adressefeltet viser alltid det man ser på, uten å legge til steg i «tilbake».
  useEffect(() => {
    const params = new URLSearchParams({ vis: set, ...(compare ? { mot: compare } : {}) });
    window.history.replaceState(null, "", `?${params}`);
  }, [set, compare]);

  // Én eller to kolonner gir ulik høyde. Hold utsnittet man ser på, på samme sted.
  const changeCompare = (next: IconSetId | null) => {
    const visible = [...(listRef.current?.children ?? [])].find(
      (element) => element.getBoundingClientRect().bottom > 160,
    );
    anchorRef.current = visible
      ? { element: visible, top: visible.getBoundingClientRect().top }
      : null;
    setCompare(next);
  };
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    anchorRef.current = null;
    window.scrollBy({
      top: anchor.element.getBoundingClientRect().top - anchor.top,
      behavior: "instant",
    });
  }, [compare]);

  const panes = compare ? [set, compare] : [set];

  return (
    <>
      <div className={styles.switcher}>
        <fieldset className={styles.choices}>
          <legend className="sr-only">Ikonsett</legend>
          {ICON_SETS.map((option) => (
            <label key={option.id} className={styles.choice}>
              <input
                type="radio"
                name="ikonsett"
                value={option.id}
                checked={set === option.id}
                onChange={() => setSet(option.id)}
                className="sr-only"
              />
              <MotifIcon set={option.id} motif="welfare" size={26} />
              <span className={styles.choiceLong}>{setLabel(option)}</span>
              <span className={styles.choiceShort}>{option.shortName}</span>
            </label>
          ))}
        </fieldset>
        <label className={styles.compare}>
          Sammenlign med
          <select
            value={compare ?? ""}
            onChange={({ target }) =>
              changeCompare(isIconSetId(target.value) ? target.value : null)
            }
          >
            <option value="">Ingen</option>
            {ICON_SETS.map((option) => (
              <option key={option.id} value={option.id}>
                {setLabel(option)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div ref={listRef}>
        {EXCERPTS.map(({ id, title, note, Excerpt }) => (
          <section key={id} className={styles.excerpt} aria-labelledby={id}>
            <h2 id={id} className="em-display">
              {title}
            </h2>
            <p className="em-muted">{note}</p>
            <div className={styles.panes} data-count={panes.length} onClickCapture={keepOnPage}>
              {panes.map((paneSet, index) => (
                <div
                  key={index}
                  role="group"
                  aria-label={labelOf(paneSet)}
                  className={index > 0 ? styles.secondPane : undefined}
                >
                  {compare ? <p className={styles.paneLabel}>{labelOf(paneSet)}</p> : null}
                  <Excerpt set={paneSet} state={sample} onChange={setSample} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

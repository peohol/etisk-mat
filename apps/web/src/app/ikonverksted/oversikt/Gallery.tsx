"use client";

import { useState } from "react";
import { MotifIcon } from "../MotifIcon";
import { MOTIF_GROUPS, SET_LABELS, type IconSetId } from "../sets";
import styles from "../workshop.module.css";

const SETS: readonly IconSetId[] = ["today", "nature"];
const SIZES = [16, 20, 24, 32, 48, 72] as const;

export function Gallery() {
  const [size, setSize] = useState<number>(48);
  const [greyscale, setGreyscale] = useState(false);
  const [hideNames, setHideNames] = useState(false);

  return (
    <>
      <div className={styles.tools}>
        <fieldset className={styles.sizes}>
          <legend>Størrelse</legend>
          {SIZES.map((option) => (
            <label key={option} className={styles.size}>
              <input
                type="radio"
                name="storrelse"
                className="sr-only"
                checked={size === option}
                onChange={() => setSize(option)}
                aria-label={`${option} piksler`}
              />
              {option}
            </label>
          ))}
        </fieldset>
        <label className={styles.toggle}>
          <input type="checkbox" checked={greyscale} onChange={() => setGreyscale(!greyscale)} />
          Gråtoner
        </label>
        <label className={styles.toggle}>
          <input type="checkbox" checked={hideNames} onChange={() => setHideNames(!hideNames)} />
          Skjul navn
        </label>
      </div>

      <div className={`${styles.row} ${styles.columns}`} aria-hidden="true">
        <span className={styles.motifName} />
        {SETS.map((set) => (
          <span key={set}>{SET_LABELS[set]}</span>
        ))}
      </div>
      <div className={greyscale ? styles.grey : undefined}>
        {MOTIF_GROUPS.map((group) => (
          <section key={group.name} className={styles.group}>
            <h2 className="em-display">{group.name}</h2>
            <ul>
              {group.motifs.map((motif) => (
                <li key={motif.id} className={styles.row}>
                  <div className={hideNames ? "sr-only" : styles.motifName}>
                    <h3>{motif.name}</h3>
                    {motif.note ? <p className="em-faint">{motif.note}</p> : null}
                  </div>
                  {hideNames ? <span className={styles.motifName} aria-hidden="true" /> : null}
                  {SETS.map((set) => (
                    <span
                      key={set}
                      role="img"
                      aria-label={`${motif.name}, ${SET_LABELS[set]}`}
                      className={styles.cell}
                    >
                      <MotifIcon set={set} motif={motif.id} size={size} />
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

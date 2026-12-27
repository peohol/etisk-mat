"use client";

import { useState } from "react";
import { MotifIcon } from "../MotifIcon";
import { ICON_SETS, MOTIF_GROUPS, setLabel } from "../sets";
import styles from "../workshop.module.css";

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
        {ICON_SETS.map((set) => (
          <span key={set.id}>{setLabel(set)}</span>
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
                  {ICON_SETS.map((set) => (
                    <span
                      key={set.id}
                      role="img"
                      aria-label={`${motif.name}, ${setLabel(set)}`}
                      className={styles.cell}
                    >
                      <MotifIcon
                        set={set.id}
                        motif={motif.id}
                        size={size}
                        style={
                          set.id === "today" && motif.id === "heart"
                            ? { fill: "currentColor" }
                            : undefined
                        }
                      />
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

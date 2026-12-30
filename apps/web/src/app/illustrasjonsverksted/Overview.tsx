"use client";

import { familyWith, FAMILIES, FAMILY_IDS, isWide, MOTIFS } from "./drawings";
import { Illustration } from "./Illustration";
import type { Setup } from "./presets";
import { resolveSpot, SHOW, withSpot, type Spot } from "./settings";
import { SITUATION_IDS, SITUATIONS, type SituationId } from "./situations";
import styles from "./workshop.module.css";

/** Ett raskt valg for hvert sted: som i dag, uten, eller en av retningene. */
const CHOICES: { id: string; mark: string; label: string; values: Partial<Spot> }[] = [
  { id: "today", mark: SHOW.today, label: SHOW.today, values: { show: "today" } },
  { id: "none", mark: SHOW.none, label: "Uten illustrasjon", values: { show: "none" } },
  ...FAMILY_IDS.map((family) => ({
    id: family,
    mark: FAMILIES[family].mark,
    label: `${FAMILIES[family].mark} ${FAMILIES[family].label}`,
    values: { show: "drawing", family } satisfies Partial<Spot>,
  })),
];

export function Overview({
  setup,
  onChange,
  onOpen,
}: {
  setup: Setup;
  onChange: (setup: Setup) => void;
  onOpen: (id: SituationId) => void;
}) {
  return (
    <div className={styles.overview}>
      <p>
        Alle stedene samlet. Velg retning, eller slå av illustrasjonen der du ikke vil ha den.
        Valgene lagres med én gang, og gjelder oppsettet som er valgt øverst.
      </p>
      <ul>
        {SITUATION_IDS.map((id) => {
          const spot = resolveSpot(setup.config, id);
          const { label, verdict } = SITUATIONS[id];
          const current = spot.show === "drawing" ? spot.family : spot.show;
          return (
            <li key={id}>
              <div className={styles.thumb} data-off={spot.show !== "drawing"}>
                <Illustration
                  motif={spot.motif}
                  style={{ ...spot, family: familyWith(spot.family, spot.motif) }}
                  css={isWide(spot.motif) ? { width: "100%" } : { height: "100%" }}
                />
              </div>
              <div className={styles.about}>
                <h2>{label}</h2>
                <p>
                  <strong>{verdict.use ? "Bruk." : "La være."}</strong> {verdict.text}
                </p>
                <div className={styles.choices} role="group" aria-label={`Valg for ${label}`}>
                  {CHOICES.map(({ id: choice, mark, label: name, values }) => (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={current === choice}
                      aria-label={`${label}: ${name}`}
                      title={name}
                      onClick={() =>
                        onChange({ ...setup, config: withSpot(setup.config, id, values) })
                      }
                    >
                      {mark}
                    </button>
                  ))}
                  <button type="button" className={styles.see} onClick={() => onOpen(id)}>
                    Se i appen
                  </button>
                </div>
                {spot.show === "drawing" ? (
                  <p className={styles.hint}>Viser «{MOTIFS[spot.motif].label}».</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

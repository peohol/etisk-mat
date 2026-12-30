"use client";

import { Icon } from "@etisk-mat/ui";
import { DRAWINGS } from "./drawings";
import { FilmDrawing } from "./FilmDrawing";
import { filmOptions } from "./film-settings";
import { FAMILY_IDS, materialOf } from "./materials";
import { PRESET_IDS, PRESETS, presetSetup, RECOMMENDED, type Setup } from "./presets";
import { chosenIn } from "./settings";
import { Scoped } from "./Scoped";
import { useSeen, useSkin } from "./use-skin";
import own from "./samples.module.css";
import styles from "./workshop.module.css";

/* De ferdige kombinasjonene, hver vist som et lite utsnitt av appen. */

const LEFT_OUT = [
  ["Matfoto", "Bildene har sin egen overflate. Korn eller papir oppå gjør maten grå."],
  ["Tekst, ikoner og skårringer", "De må være skarpe, og fargen i skårene betyr noe."],
  ["Søkefelt og skrivefelt", "En glatt flate viser at det er her du skriver."],
  ["Etiketter oppå bilder", "De er små og ligger på noe som allerede er urolig."],
  ["Små knapper inne i lister", "Mange teksturer tett i tett ser fort skittent ut."],
] as const;

export function Combos({
  dark,
  textures,
  density,
  onOpen,
  onCompare,
}: {
  dark: boolean;
  textures: boolean;
  density: number;
  onOpen: (setup: Setup) => void;
  onCompare: (setup: Setup) => void;
}) {
  return (
    <div className={styles.wall}>
      <ul className={styles.combos}>
        {PRESET_IDS.filter((id) => id !== "today").map((id) => (
          <li key={id} data-best={id === RECOMMENDED}>
            <Combo setup={presetSetup(id)} dark={dark} textures={textures} density={density} />
            <div className={styles.about}>
              <h2>
                {PRESETS[id].label}
                {id === RECOMMENDED ? <span>Min anbefaling</span> : null}
              </h2>
              <p>{PRESETS[id].idea.replace(/^Min anbefaling\. /, "")}</p>
              <p className={styles.hint}>
                {FAMILY_IDS.map(
                  (family) => materialOf(chosenIn(presetSetup(id).config, family, dark)).label,
                ).join(", ")}
              </p>
              <div className={styles.links}>
                <button type="button" onClick={() => onOpen(presetSetup(id))}>
                  Se den i appen
                </button>
                <button type="button" onClick={() => onCompare(presetSetup(id))}>
                  Sammenlign med i dag
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <section className={styles.leftOut}>
        <h2>Her har jeg latt være</h2>
        <p>Noen flater er bedre uten tekstur. De er like i alle kombinasjonene.</p>
        <dl>
          {LEFT_OUT.map(([what, why]) => (
            <div key={what}>
              <dt>{what}</dt>
              <dd>{why}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function Combo({
  setup,
  dark,
  textures,
  density,
}: {
  setup: Setup;
  dark: boolean;
  textures: boolean;
  density: number;
}) {
  const [ref, seen] = useSeen();
  const { skin } = useSkin(setup, dark ? "dark" : "light", textures, density, seen);
  const film = textures ? filmOptions(setup.config) : null;
  return (
    <Scoped rootRef={ref} skin={skin} dark={dark} className={own.scene}>
      <h3 className="em-display">Dagens middag</h3>
      <div className={own.sceneRow}>
        <div className="em-card em-card--pad">
          <h4>Hva kan jeg lage?</h4>
          <p className="em-muted">
            Kryss av for det du har i kjøleskapet, så finner vi rettene du er nærmest å kunne lage.
          </p>
          <div className={own.row}>
            <button type="button" className="em-filterchip" aria-pressed="true">
              Vegetar
            </button>
            <button type="button" className="em-filterchip" aria-pressed="false">
              Suppe
            </button>
            <button type="button" className="em-filterchip" aria-pressed="false">
              Bakst
            </button>
          </div>
          <div className={own.row}>
            <button type="button" className="em-btn em-btn--primary">
              <Icon name="pot" size={18} mono />
              Vis rettene
            </button>
            <button type="button" className="em-btn em-btn--ghost">
              Nullstill
            </button>
          </div>
        </div>
        <div className={`em-card ${own.sceneDrawing}`}>
          <FilmDrawing src={DRAWINGS.canMake} film={film} width={230} density={density} />
        </div>
      </div>
    </Scoped>
  );
}
